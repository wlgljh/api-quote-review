# API Quote Review

[Compare two quotes](https://wlgljh.github.io/api-quote-review/#en) · [Replay the evidence](https://wlgljh.github.io/api-quote-review/#en/proof) · [Download one offline HTML file](https://github.com/wlgljh/api-quote-review/releases/download/v2.3.0/api-quote-review.html) · [中文说明](GUIDE.zh.md)

A benchmark says the new offer retained **90% of cached tokens**. The same workload can save $0.42 or cost $1.30 more. Which model lost those reads?

[![With 200,000 reads lost, B rises from $3.48 to $5.20 as the loss moves to Large. A stays at $3.90. One token separates the two decisions.](docs/range.svg)](https://wlgljh.github.io/api-quote-review/#en)

## Try it in a minute

1. Pick **48,837** and then **48,838**. Both B bills round to $3.90. The exact differences have opposite signs. Moving the slider changes a hypothetical split.
2. Click **Enter a measured count or limit**. Choose **At least** and enter **48,838**. Now A costs less for *every* remaining allocation. Undo to recover the original uncertainty.
3. Open **Evidence**. Four Knolo queries replay locally. One correctly answers a question about *requests*. Try using it to price *tokens* and see why it is excluded.

Use [Inputs](https://wlgljh.github.io/api-quote-review/#en/edit) to compare your own linear USD rates, usage and per-model limits. With three or more models the chart can show a band. A single count may still leave a range. Expand any model to inspect all six charges. Save JSON to reopen, CSV to analyze or print a report.

Use aggregate text counts only. No new hits, cache writes, tools, tiers, credits, tax or request-level rounding. Sample rates and usage are fictional. The page does not upload inputs or autosave. Open the [standalone file](docs/index.html) in a modern browser with Web Crypto. No server or API key is required.

### Your dashboard reports retained tokens

[Open the prefilled example](https://wlgljh.github.io/api-quote-review/#en/retained). Large started with 1,000,000 cached input tokens. If it retained **at least 951,163**, it lost **at most 48,837**. B costs $3.48 to $3.8999982, so B wins. Click **Try Retained ≥ 951,162**. Both outcomes are possible again. Click **Try Retained = 951,162** and A wins. You can also enter a counter by hand.

The dialog previews each condition before applying it. Switching between **Retained** and **Lost** converts a valid count and reverses the bound. The expandable table describes exact readings on the selected row, which may have different cutoffs from the chart. [See how the intervals are calculated](METHOD.md#reading-another-counter).

## Already have a spreadsheet?

Open [Inputs](https://wlgljh.github.io/api-quote-review/#en/edit) → **Import table** → **Try example**. Replace the [template](examples/quotes.csv) with one row per model or paste cells including the header. Enter the total number of cached tokens B retained across all models. For the sample, enter `1800000`. Preview the range, then edit the rows or use the comparison. Closing the preview leaves the draft alone.

With six or more models, **Find a model** jumps to the selected input or opens its itemized charges. The example table reproduces the same bounds using the **custom** path. The receipts still refer to the original sample. [Column definitions and host instructions](HOST.md#quote-tables) explain how to run your own table locally.

## If you can check just one model

Try **[Inputs](https://wlgljh.github.io/api-quote-review/#en/edit) → Import table → Three models → Use table**. A costs $7. B could cost $5 to $9. Which counter would you ask an operator to read?

- **Long**, the chart row, can settle some cases. But a measured zero on Long still permits the full $5 to $9 range.
- **Basic** always determines the bill here. Fast and Long add the same amount per lost token. Once you know the count for Basic, the split between those two makes no difference.

Click **Enter a measured count or limit**. Choose Basic and enter `600000`. B costs $6.60. Undo and try the same count on Long. Now A costs less in every remaining split. The [three-row CSV](examples/three-models.csv) uses 2,000,000 retained tokens.

The [method](METHOD.md#which-row-to-measure) compares the worst remaining bill width after each possible single-row measurement. A chart cutoff belongs only to its labeled model. The [MCP reply](HOST.md#choosing-a-measurement) keeps those roles separate.

## Reproduce

Use Node.js 22 or 24 and npm. The locked install needs a package registry or populated cache. Subsequent checks work offline.

```sh
git clone https://github.com/wlgljh/api-quote-review.git
cd api-quote-review
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run rebuild
```

| Command | Check |
| --- | --- |
| `npm test` | Independent billing oracles, saved reports, DOM interactions, accessibility rules and a deterministic rebuild of the standalone page and figures. |
| `npm run demo:host` | Ask the local MCP tool about both sides of the cutoff, then confirm the original answer is unchanged. No model call. |
| `npm run verify` | Verify and cite the four shipped receipt bundles, read the exact objects via MCP and reproduce the decision. |
| `npm run replay` | Search the same image again and export fresh, redacted receipts. |
| `npm run rebuild` | Build an image from only the four public Markdown cards, compare both pins and replay the workflow. |

### For an agent host

Run `npm run demo:host` for a live stdio conversation. The [local MCP tool](HOST.md#local-mcp-tool) lets a host ask “What if row 2 lost at least 48,838 cached input tokens?” The reply keeps the original `NEED_SPLIT` beside the conditional `A_CHEAPER`. Each call starts from the same file. For one-off checks run these commands.

```sh
node tools/check-report.mjs --json examples/aggregate.json
node tools/check-report.mjs --json examples/ceiling.json
node tools/check-report.mjs --json examples/floor.json
```

The decisions are `NEED_SPLIT`, `B_CHEAPER` and `A_CHEAPER`. The JSON includes exact dollar strings, sufficient bounds and per-claim receipt references. The same command accepts a saved report. It recomputes both witnesses and the selected scenario. **Use the aggregate decision** until an observation rules out the other splits. [Method and file contract](METHOD.md) · [Host integration](HOST.md)

## What each receipt supports

| Verified object | Use in this case |
| --- | --- |
| [Input convention](cards/meter.md) | Count reads once whether the input field already includes them or reports only fresh input. |
| [Price sheet](cards/tariff.md) | Read the fictional A and B rates from the retrieved object. User edits remain separate. |
| [Allocation rule](cards/allocation.md) | Generate attainable lower and upper bills and compare before rounding. |
| [Request coverage](cards/requests.md) | Demonstrate a valid lookup with an incompatible unit. |

A receipt checks retrieval integrity. It cannot attest to a supplier quote or a customer's actual usage. Compare these identifiers with an independently obtained copy. [Image](evidence/quotes.v5) · [Policy](evidence/policy.json) · [Verify and cite output](evidence/verification.json) · [Decision and witnesses](evidence/decision.json) · [Walkthrough](VERIFY.md)

```text
sha256     fe15ae4540c2700bc0b3dbbaf26b5d25407773e99f9a6cb60882a8c9638fcb8f
stateRoot  sha256-47bab829e9df52f92f855294fa1d62b13abddc23b0b9ada170aaefd8ef5d203a
```

An original Lane 3 entry for the [Knolo Open-Source Challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294). The entrant is the holder of the wlgljh account. With the entrant's authorization, OpenAI Codex created the synthetic case, pack, implementation, tests and documentation and ran the checks. [Apache-2.0](LICENSE) covers this contribution. [Third-party notice](NOTICE).
