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

Use JSON with unique keys. Give one row per model in the observed workload. The shipped quote recognizes `small` and `large`. Editing the rates in the web application creates a separate case in memory. To publish a different tariff with its own retrieval evidence, review the assumptions and build a new image.

- `unit` must be `cached_input_tokens`. `retained` counts the original cached tokens B still serves as reads. It is an exact count over all rows.
- Each row needs `model`, `basis`, `input`, `read` and `output`. The basis is `inclusive` when input contains reads or `fresh` when it excludes them. `read` is the original cached input on A.
- Optional `lostAtLeast` and `lostAtMost` are inclusive limits on the number of displaced reads for that row. They default to zero and the original read count. Use equal bounds for an exact observation.
- Token counts are canonical nonnegative decimal strings of up to 24 digits. The input is a prior summary. De-duplicate raw events upstream. Provide well-formed UTF-8 JSON from a trusted source. The report importer and local host reject repeated keys in an object, including equivalent escaped spellings.
- A and B replay the same workload. Outputs stay fixed, B may lose hits and cannot gain new ones. No cache writes, requests billed by count, provider-specific tiers, discounts, minimums or billing-period rounding. Extra row fields and inconsistent totals stop the calculation.

Rates are nonnegative USD strings per million tokens with up to nine digits before the point and six after. Internally a rate in microdollars per million times a token count gives trillionths of a dollar. Integer comparison happens before display rounding. No fractional token allocation is allowed.

## Why these endpoints are sharp

For each row i, let dᵢ be B's fresh price minus its read price. Let lᵢ be its lost count with lower and upper bounds Lᵢ and Uᵢ. The total loss D must lie between the sums of the lower and upper bounds. Otherwise the observations cannot coexist.

The variable part of B is the sum of dᵢ × lᵢ divided by a million. Begin at every Lᵢ, then allocate D − ΣLᵢ remaining losses to the lowest dᵢ first up to each Uᵢ. If another feasible solution assigns a loss to a dearer row when a cheaper row has spare capacity, moving one loss to the cheaper row preserves the constraints and cannot raise the price. Repeating this exchange yields the first allocation. Reversing the order gives the other endpoint. Both are actual integer witnesses. Sorting dominates the work at O(n log n).

The app reports a winner only when the entire interval lies strictly on one side of A. If both endpoints equal A it reports `TIE`. An interval containing both a tie and a strict winner yields `NEED_SPLIT`. For two rows with different marginal prices, measuring one split determines the other. The core report's `next` field describes that two-model breakpoint. It is null for larger cases.

## What the chart adds

[The sweep](src/sweep.mjs) selects a movable row with the largest price difference. Call its lost count x. Its feasible integer interval runs from the larger of its own floor and D minus all other ceilings, through the smaller of its own ceiling and D minus all other floors. A single feasible point needs no slider.

Hold x fixed. Allocate the remaining losses in both cost orders, just as above. Both B bounds are nondecreasing in x. Moving a loss to the selected row replaces a cost no higher than its own. The slopes change only when another row's spare capacity fills. The plotted vertices use those cumulative capacities. The shaded band shows the conditional endpoints. A discrete allocation need not realize every price inside the band.

The last integer with the **upper** bill strictly below A is sufficient for B up through that point. The first with the **lower** bill above A is sufficient for A from there onward. Either threshold can be absent. Binary search uses exact integers. Plot coordinates alone use floating point. Every chosen point is checked by running the underlying solver with equal lower and upper limits on the selected row.

The endpoint calculation costs O(n log n). Building the plot takes O(n² + n log U) time for n models and a selected interval of width U, with O(n) stored vertices. Inputs are limited to 128 models. The cost does not grow linearly with the number of tokens.

## Which row to measure

With a known total and only two free rows, either exact count fixes both. With three or more free rows, the chart axis and the most useful counter can differ. For an undecided comparison the [planner](src/measurement.mjs) asks which **single exact reading minimizes the widest possible remaining range in B's bill**. It assumes no probabilities or measurement costs. It does not optimize expected savings or the probability of deciding the winner.

1. Satisfy all floors. Let S be the remaining losses and c the spare capacity of the row to check. Other rows together can absorb C. Their eventual total t ranges over every integer in `[max(0, S − c), min(S, C)]`.
2. For fixed t, the measured row has a known cost, common to both bounds. Let F(t) be the cheapest cost of placing t losses in the other rows. The dearest placement costs F(C) − F(C − t), by exchanging filled and unused capacity. So the width is `F(C) − F(C − t) − F(t)`.
3. Adding one loss to F uses the next cheapest slot. These increments never decrease, even with negative marginal rates. The width is symmetric about C/2 and is nondecreasing up to the middle. Thus clamping ⌊C/2⌋ to the feasible integer range gives a maximum. Either middle integer works for odd C when both are feasible.
4. Compute that width for every candidate and take the minimum. Break ties by preferring the chart row, then file order. Two sorted lists shared by all candidates give O(n²) time and O(n) extra space. The number of operations is independent of the token count.

For the [three-row example](examples/three-models.csv), B starts at $4 with every hit retained. One million reads are lost. Each million costs an extra $1 on Basic and $5 on Fast or Long. If x is the count on Basic then `B(x) = 9 − 4x/1,000,000`. The other two rows have no influence on the total once x is known. At 500,000 the offers tie. The chart remains on Long to keep its monotone thresholds, and the recommendation points to Basic.

## Reading another counter

Let `R` be the cached input count on A for one row, `x` the lost count and `y` the count retained on B. Because the allocation rule disallows new hits, `x + y = R`. A lower bound on either quantity is an upper bound on the other. For example, `y ≥ 951163` when `R = 1000000` gives `x ≤ 48837`. The original total and all other rows' limits still apply.

The default chart uses a row with maximal marginal cost. For a different row the lower and upper bill curves can change direction. [The interval calculation](src/readings.mjs) divides each linear segment at its intersections with A. At each crossing it keeps the integer floor and the following integer as potential starts, including a floor equal to an endpoint. Between consecutive starts neither comparison can change sign at an integer. A horizontal segment equal to A already has both endpoints in the partition. Classifying the first count of each piece and merging adjacent identical outcomes preserves isolated ties. Retained ranges reverse the ordering. This only visits capacity boundaries and crossings, even with 24-digit counts.

For [middle.csv](examples/middle.csv), set the total retained count to 3,000,000. Each row starts with 2,000,000 reads. Use millions of tokens as the unit. A costs $5. With losses of 3 in total and loss costs of $0, $1 and $2 per million, suppose Middle loses x. The largest possible B bill is `x + 2 × min(2, 3 − x)`. It reaches $5 at x = 1 and falls to $4 at both ends. At x = 1 the lowest possible bill is $1. So B wins on both sides of the middle reading, but it could tie at exactly 1,000,000. An upper bound that includes this reading does not settle the choice. Previews of one-sided limits run a new bounded comparison over the entire interval.

## Saved case format

[The project module](src/project.mjs) accepts a bare input using the reference tariffs or an `api-quote-review/v1` export of at most 1 MiB. The latter contains the reference `pin`, `input`, a pair of `prices` per model, optional display names in `labels`, the complete `report` and a `simulation`. Its `edge` names the selected lower or upper witness. Import recomputes both reports and checks the entire structure before replacing the current case. A saved report is an editable calculation record. Someone who changes inputs and recomputes the results can produce a different, internally consistent report.

The reference meter and allocation rules continue to apply when a user replaces the rates. IDs are lowercase ASCII letters, digits, underscores or hyphens, starting with a letter, up to 32 characters. The editor creates IDs and permits separate local labels, including Chinese names. CSV rows preserve exact text and prefix potentially active spreadsheet labels with an apostrophe. Use JSON for lossless reimport.

## Independent checks

[One test](test/quote.test.mjs) bills every one of the 200,001 splits directly at the integer cent-per-million rates. It counts 48,838 splits favoring B and 151,163 favoring A. These counts describe possible allocations. They say nothing about how likely any split is.

[A second oracle](test/oracle.test.mjs) enumerates 3,000 allocations grouped into 1,944 feasible problems with three models. It checks the lower and upper amounts, the actual witness splits, each conditional endpoint, the chart segments and the threshold decisions for positive, tied and mixed marginal costs. This is a bounded test in addition to the exchange argument.

[The measurement oracle](test/measurement.test.mjs) visits 43,572 allocations grouped into 3,144 three-, four- and five-model cases. For the 1,883 undecided cases with at least three free rows it groups the bills by exact reading on each row. All 21,873 groups contribute to the worst widths checked against the suggestion. Each group's decision is also compared with the interval table for both lost and retained readings. A separate fixture has a 24-digit count and an interior marginal rate that beats both extremes.
