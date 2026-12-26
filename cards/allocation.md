# Lost hit allocation

An aggregate can conceal how misses are distributed. Ask how many of the
previously cached input tokens B retained across the whole replay. Subtract
that integer from the original cached count to find the exact loss pool.
Assume no new hits. A row can lose at most its own original hits. Narrow
that interval only with evidence, such as a per-model lower or upper bound.

Start at every lower loss bound. For the lowest B cost fill the spare loss
capacity in order of increasing extra cost per lost hit. Reverse that order
for the highest B cost. Moving one unit of loss from a dearer row to a cheaper
row cannot increase the bill. This exchange argument makes both bounds
attainable, even when a rate difference is negative. Return both allocations.

Call a winner only if the entire feasible range strictly beats the other
offer. Reserve a tie for equality throughout. Otherwise defer and request a
per-model loss count. Compare before display rounding. Never silently spread
losses in the same proportion across models.

```json
{"rule":"allocation","mode":"bounded_loss","newHits":false,"compare":"strict_before_rounding"}
```

Original decision rule. Apache-2.0.
