# Give a host a decision it can defend

Start with aggregate counts. A model can ask for the missing measurement, but it should never invent the missing split. The local checker does the arithmetic and replays the evidence. It needs no API key or live model.

```sh
node tools/check-report.mjs --json examples/aggregate.json
```

One JSON object is written to stdout on success. Treat a nonzero exit code as an unavailable result. Diagnostics go to stderr without echoing the input file, path or aliases. Pass a local file path with an argument array, never a shell fragment.

## Local MCP tool

With dependencies installed, run `node tools/demo-host.mjs` for a complete stdio exchange using the fictional example. Add `--zh` for Chinese. The demo uses a short client, starts the real server and exits. No model, API key or account is involved.

For your own host, **choose one** of these commands to preview a launch configuration.

```sh
node tools/quote-mcp.mjs --config examples/aggregate.json
node tools/quote-mcp.mjs --config --retained 1800000 examples/quotes.csv
```

For a web export, replace `examples/aggregate.json` with the path to your saved JSON. The preview validates the file and prints a JSON object with absolute paths. Keep it private. Merge its `api-quote-review` entry into a compatible client's `mcpServers` section, or use the printed `command` and `args` in another stdio host. No settings are changed automatically. The server reads one snapshot at launch, replays the pinned receipts with Knolo Core and discards the saved slider position. Restart after changing the file.

### A four-call example

Call `review_api_quote` with each argument object in order. The first data row is 1, excluding headers. Counts are whole **lost cached input tokens** on B, as decimal strings.

| Arguments | As loaded | Under that assumption |
| --- | --- | --- |
| `{}` | NEED_SPLIT | No scenario |
| `{"ifLost":[{"row":2,"relation":"at_most","lostCachedInputTokens":"48837"}]}` | NEED_SPLIT | B_CHEAPER |
| `{"ifLost":[{"row":2,"relation":"at_least","lostCachedInputTokens":"48838"}]}` | NEED_SPLIT | A_CHEAPER |
| `{}` | NEED_SPLIT | No scenario |

The same result is available as structured content and JSON text. The `api-quote-review/scenario-v1` reply includes the receipt roles, scope and flags described below. `asLoaded` and the optional `whatIf` have the same decision and exact USD fields. Each uses `followUp.row` in place of `followUp.model`. A null cutoff means that bound alone cannot establish the corresponding strict advantage. A null `exactTie` means no single tie count is reported. More than two rows can leave a range even after a measurement.

Use `exactly`, `at_least` or `at_most`. Put **all** assumptions for one scenario in the same call. Up to 256 conditions can tighten the original limits, including two bounds on the same row. The tool rejects infeasible combinations. Treat any protocol error or `isError` as no result. Only use a conditional conclusion with its stated assumptions. To record a measurement, update the input and restart the server.

The tool accepts no paths. It omits model identifiers, display names, individual prices and the full allocation. Dollar ranges and token bounds still reveal information. A host can send results to a remote model. Use the offline page or CLI when that is inappropriate.

### Retained inputs

Some meters report the number still cached on B. With this same two-row example, pass the following arguments to `review_api_quote`.

```json
{"ifRetained":[{"row":2,"relation":"at_least","retainedCachedInputTokens":"951163"}]}
```

The second row has 1,000,000 original cached tokens. Its retained lower limit becomes a loss upper limit of 48,837. The result is `B_CHEAPER` under that condition. The unconstrained answer stays `NEED_SPLIT`. [Try the same condition in the page](https://wlgljh.github.io/api-quote-review/#en/retained).

You can combine `ifLost` and `ifRetained`. Both take nonempty lists when present and together allow at most 256 entries. Use decimal strings for all token counts. Each condition constrains one row and must fit its original cache count. The result intersects every condition with the loaded row limits and the aggregate. The `whatIf.conditions` array always describes **losses**, listing the original loss assumptions first and the converted retained assumptions second. An impossible combination produces a tool error.

The CLI argument `--retained` supplies a **whole-table total** when loading a CSV. The tool's `ifRetained` assumptions apply to individual rows inside that total.

## Choosing a measurement

If at least three counts are still free and the decision is `NEED_SPLIT`, look for `bestMeasurement`. Use its **one-based data row** for an exact observation, excluding headers. The CLI and MCP tool use the same row order. In the MCP reply, look inside `asLoaded` or `whatIf` for the corresponding advice. Each advice object applies to its own assumptions.

```sh
node tools/check-report.mjs --json --retained 2000000 examples/three-models.csv
node tools/quote-mcp.mjs --config --retained 2000000 examples/three-models.csv
```

In [this table](examples/three-models.csv), `bestMeasurement.row` is 1. The current width is USD 4.00. The worst remaining width is USD 0.00. **Any exact reading on row 1 fixes the bill**. This follows from the [width calculation](METHOD.md#which-row-to-measure). The guaranteed reduction can be zero for other workloads. It does not describe a saving or a probability.

The chart uses row 3. The MCP tool's `followUp.row` and CLI's `followUp.model` identify the row for the sufficient thresholds. Always keep those thresholds with that row.

| Condition on this table | Conditional answer | Conditional B, USD |
| --- | --- | --- |
| Row 1 loses exactly 600,000 | B_CHEAPER | 6.60 |
| Row 3 loses exactly 600,000 | A_CHEAPER | 7.40 to 9.00 |
| Row 3 loses exactly 0 | NEED_SPLIT | 5.00 to 9.00 |

For example, call `review_api_quote` with `{"ifLost":[{"row":1,"relation":"exactly","lostCachedInputTokens":"600000"}]}`. This leaves the original answer unchanged. When just two rows are free, either exact count fixes both and the reply omits `bestMeasurement`.

## Quote tables

Use a local UTF-8 CSV or tab-separated file up to 1 MiB. The extra argument is an observed count of cached input tokens retained across all rows. Do not derive it from the fraction of requests with a cache hit.

```sh
node tools/check-report.mjs --json --retained 1800000 examples/quotes.csv
```

The [sample table](examples/quotes.csv) reproduces the example bill using custom prices. The checker assigns `model_1` to the first data row and `model_2` to the second. The returned `followUp.model` points to `model_2` here. Keep the alias mapping local and regenerate it after changing row order. The tariff role is `reference_only`, even if a user enters the same numbers as the fictional tariff.

Use one header and 1–128 data rows. Headers can be reordered. The Chinese template in the offline page works too.

| Columns | Meaning |
| --- | --- |
| `model` | Unique alias up to 48 characters. Each record fits on one physical line. |
| `total_input`, `fresh_input` | Fill exactly one per row. Total includes reads. Fresh excludes reads. If the convention is uniform, the unused column can be omitted. |
| `cache_read`, `output` | Original cache reads and output on A in tokens. |
| `A_fresh`, `A_read`, `A_output` | USD per million tokens on A. Use 0 for a free rate. |
| `B_fresh`, `B_read`, `B_output` | USD per million tokens on B. |
| `loss_min`, `loss_max` | Optional lower and upper limits on lost reads for that model. Defaults are zero and the original reads. |

Keep numbers as plain text. Counts are nonnegative integers of up to 24 digits. Rates take up to nine integer digits and six decimal places with a decimal point. Use normal CSV quoting for commas and double a quote inside a quoted field. A mismatched row, unknown header or incompatible total stops the entire import. The CSV from **Save report** contains the calculation results. Reopen a report with its JSON file.

## Example response to a user

> Offer A costs $3.90. Offer B can cost $3.48–$5.20. How many formerly cached tokens did Large lose on B? A count of at most 48,837 makes B cheaper. At least 48,838 makes A cheaper. These are fictional rates.

Cite the [meter](evidence/meter.receipt.json), [rates](evidence/tariff.receipt.json) and [allocation rule](evidence/allocation.receipt.json) with the [pack pin](evidence/pin.json). A request-coverage citation is relevant only when explaining why the request percentage was excluded.

## Handle the result

| Field in `api-quote-review/answer-v1` | Host action |
| --- | --- |
| `decision` | Recommend a cheaper offer only for `A_CHEAPER` or `B_CHEAPER`. `TIE` means equality throughout. `NEED_SPLIT` calls for more evidence. |
| `aUsd`, `bUsd`, `bMinusAUsd` | Keep exact strings. The two ranges contain attainable endpoints. Positive B minus A means B costs more. |
| `followUp` | Null when settled. Otherwise ask about the named model in lost cached input tokens. Use a bound only when that field is present and non-null. Zero is a valid count. |
| `reference.receipts` | Each lookup has a query, object ID, result root, receipt ID, bundle digest and role. `reference_only` means the sample price card cannot be cited for the custom rates. |
| `scope` | Describes the data, independently of retrieval integrity. `usageAttested` and `vendorPricesAttested` are always false. |

For an observed count set the row's `lostAtLeast` and `lostAtMost` to that count. For a one-sided observation tighten just that side. Keep pre-existing constraints. Recalculate from the full input. On a saved report use the editor, which also regenerates its witnesses.

```sh
node tools/check-report.mjs --json examples/ceiling.json
node tools/check-report.mjs --json examples/floor.json
```

The first answer has `decision = B_CHEAPER`, the second `A_CHEAPER`. With more models one count can leave a range. Never present a slider position as an observation.

## Choose the appropriate check

- `node tools/check-report.mjs --json case.json` accepts the web export or a bare case using the reference models. It verifies the local example, recomputes the report and returns the aggregate answer. It omits private display labels and the speculative slider split.
- `node tools/replay.mjs price examples/aggregate.json` runs the CLI and MCP path for the shipped tariff and returns full witnesses and retrieval bindings. See [the independent check](VERIFY.md).
- `npm run rebuild` regenerates the pack from the four public cards. An edited customer quote never changes those files.

Keep private usage and pricing in your own environment. The checker reads a local file up to 1 MiB. A matching recomputation does not establish who supplied that file. Retain an independently obtained pack identifier and the source of each observation.
