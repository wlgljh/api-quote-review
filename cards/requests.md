# Request percentage for operations

A support dashboard counts requests that had any cached input. If nine out of
ten requests report a read, its chart shows 90%. Each request votes once,
whether it read one token or a million. This is useful for an operational
coverage question. It cannot supply a cached token count for a cost comparison.

Example: nine requests each retain one token. A tenth loses 991. Nine of ten
requests still have a hit, but only nine of the original thousand cached tokens
remain. Ask for token counts by model before using this chart to compare offers.

```json
{"rule":"requests","unit":"requests_with_a_hit","purpose":"coverage_only"}
```

Original counterexample. Apache-2.0.
