# Transfer tariff schedule

Two fictional offers quote USD per million text tokens. A bills the recorded mix.
B bills retained reads at its read rate and any displaced reads at its fresh
input rate. Both offers meter exact usage once per full replay. There is no
per-request rounding, tier change, minimum, tax, credit or extra fee in this case.

Subtract the B read rate from the B fresh rate to find the price of losing a hit.
On the small model a million lost hits add $0.90. On the large model they add
$9.50. The same number of lost hits can have very different cost effects.
The table below is the executable quote for this exercise. All rates are strings.

```json
{
  "rule": "tariff", "currency": "USD", "per": "1000000",
  "models": {
    "small": {
      "A": {"fresh":"1", "read":"0.20", "output":"2"},
      "B": {"fresh":"1", "read":"0.10", "output":"2"}
    },
    "large": {
      "A": {"fresh":"10", "read":"1", "output":"8"},
      "B": {"fresh":"10", "read":"0.50", "output":"8"}
    }
  }
}
```

Original synthetic prices. Apache-2.0.
