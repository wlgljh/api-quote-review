# Input counter basis

A developer has two records for the same workload. The first says 1,200,000 input
tokens including 1,000,000 cache reads. The second says 200,000 fresh tokens
and 1,000,000 reads. Each describes 200,000 fresh and 1,000,000 cached.
Never add a cached subtotal to an inclusive count. Never subtract it from a
fresh count. Require the convention on every row and reject impossible counts.

Use one row per model, with both offers covering the same text workload.
Supply whole, nonnegative token counts as decimal strings. Resolve duplicate
request IDs before summarizing. Keep outputs fixed. Stop if cache creation,
tools, images, audio or other charges are present. This exercise prices only
three line items and assumes the upstream summaries are faithful.

```json
{"rule":"meter","basis":["inclusive","fresh"],"unit":"cached_input_tokens","charges":["fresh","read","output"]}
```

Original synthetic example. Apache-2.0.
