# From one counter to a range

Start with [the two rows](examples/aggregate.json). Each model has 200,000 fresh input tokens, one million cached input tokens and 50,000 output tokens. The first row's input includes reads. The second row reports only fresh input. [The meter card](cards/meter.md) defines that convention.

## Work the example by hand

Multiply each quantity by its [rate per million](cards/tariff.md). For small on A, the bill is 0.2 × $1 + 1 × $0.20 + 0.05 × $2 = $0.50. Large on A adds $3.40. Keeping every original hit on B would cost $0.40 + $2.90 = $3.30.

A lost read changes from the read price to the fresh price. For a million losses this adds $0.90 on small and $9.50 on large. Let x be the lost count on large. The full range 0 through 200,000 is possible.

```text
B(x) = 3.30 + (200,000 − x) × 0.90 / 1,000,000 + x × 9.50 / 1,000,000
     = 3.48 + x × 0.0000086
A    = 3.90
```

B is cheaper exactly when 86 × x < 4,200,000. The last qualifying whole count is 48,837. Uniformly assigning 10% loss to each model would give $4.34. The aggregate alone does not establish that split.

## Apply it to other counts

Use JSON with unique keys. Give one row per model in the observed workload. The shipped quote recognizes `small` and `large`. A new rate card requires a new image and review of the assumptions.

- `unit` must be `cached_input_tokens`. `retained` counts the original cached tokens B still serves as reads. It is an exact count over all rows.
- Each row needs `model`, `basis`, `input`, `read` and `output`. The basis is `inclusive` when input contains reads or `fresh` when it excludes them. `read` is the original cached input on A.
- Optional `lostAtLeast` and `lostAtMost` are inclusive limits on the number of displaced reads for that row. They default to zero and the original read count. Use equal bounds for an exact observation.
- Token counts are canonical nonnegative decimal strings of up to 24 digits. The input is a prior summary. De-duplicate raw events upstream. Provide well-formed UTF-8 JSON from a trusted source. Standard JSON parsing cannot diagnose repeated keys after parsing.
- A and B replay the same workload. Outputs stay fixed, B may lose hits and cannot gain new ones. No cache writes, requests billed by count, provider-specific tiers, discounts, minimums or billing-period rounding. Extra row fields and inconsistent totals stop the calculation.

Rates are nonnegative USD strings per million tokens with up to nine digits before the point and six after. Internally a rate in microdollars per million times a token count gives trillionths of a dollar. Integer comparison happens before display rounding. No fractional token allocation is allowed.

## Why these endpoints are sharp

For each row i, let dᵢ be B's fresh price minus its read price. Let lᵢ be its lost count with lower and upper bounds Lᵢ and Uᵢ. The total loss D must lie between the sums of the lower and upper bounds. Otherwise the observations cannot coexist.

The variable part of B is the sum of dᵢ × lᵢ divided by a million. Begin at every Lᵢ, then allocate D − ΣLᵢ remaining losses to the lowest dᵢ first up to each Uᵢ. If another feasible solution assigns a loss to a dearer row when a cheaper row has spare capacity, moving one loss to the cheaper row preserves the constraints and cannot raise the price. Repeating this exchange yields the first allocation. Reversing the order gives the other endpoint. Both are actual integer witnesses. Sorting dominates the work at O(n log n).

The app reports a winner only when the entire interval lies strictly on one side of A. If both endpoints equal A it reports `TIE`. An interval containing both a tie and a strict winner yields `NEED_SPLIT`. For two rows with different marginal prices, measuring one split determines the other. The `next` field reports the breakpoints for the higher marginal rate when the winner is uncertain. For larger cases the bounds and witnesses still work, with no single-row threshold asserted.

## Independent checks

[One test](test/quote.test.mjs) bills every one of the 200,001 splits directly at the integer cent-per-million rates. It counts 48,838 splits favoring B and 151,163 favoring A. These counts describe possible allocations. They say nothing about how likely any split is.

[A second oracle](test/oracle.test.mjs) enumerates 3,000 allocations grouped into 1,944 feasible problems with three models. It checks the lower and upper amounts, the actual witness splits and the winner for positive, tied and mixed marginal costs. This is a bounded test in addition to the exchange argument.
