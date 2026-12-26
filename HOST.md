# Give a host a decision it can defend

Start with aggregate counts. A model can ask for the missing measurement, but it should never invent the missing split. The local checker does the arithmetic and replays the evidence. It needs no API key or live model.

```sh
node tools/check-report.mjs --json examples/aggregate.json
```

One JSON object is written to stdout on success. Treat a nonzero exit code as an unavailable result. Diagnostics go to stderr without echoing the input file, path or aliases. Pass a local file path with an argument array, never a shell fragment.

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
