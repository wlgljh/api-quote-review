# API Quote Review

**A replay keeps 90% of its cached tokens. Does it cost less?** Here the same 90% supports a **$0.42 saving** or a **$1.30 increase**. Ask one more question before quoting a number.

[Try the slider](https://wlgljh.github.io/api-quote-review/) · [中文试算](https://wlgljh.github.io/api-quote-review/#zh) · [Offline HTML](docs/index.html) · [Verification output](evidence/verification.json) · [中文说明](GUIDE.zh.md)

A developer comparing two text API offers gets a summary from a benchmark. Out of two million cached input tokens on A, B retained 1.8 million. We know each model's original workload and both price sheets. The summary lost the **split** of the 200,000 displaced reads.

| One possible split | Lost on small | Lost on large | A | B | B − A |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cheapest B | 200,000 | 0 | $3.90 | $3.48 | −$0.42 |
| Last split favoring B | 151,163 | 48,837 | $3.90 | $3.8999982 | −$0.0000018 |
| First split favoring A | 151,162 | 48,838 | $3.90 | $3.9000068 | +$0.0000068 |
| Costliest B | 0 | 200,000 | $3.90 | $5.20 | +$1.30 |

**Next measurement** — did the large model lose at least 48,838 cached tokens? If yes, A costs less. Otherwise B costs less. At the boundary both B bills display as $3.90 to the cent.

All rates and usage are invented. The [two witnesses](evidence/decision.json) show actual allocations and subtotals at the extremes. This example assumes linear pricing without additional fees. It makes no claim about an actual provider or invoice.

## Reproduce

Node.js 22 or 24 and npm. The HTML file runs directly, including offline. It calculates the example locally. The commands below perform the separate Knolo checks.

```sh
git clone https://github.com/wlgljh/api-quote-review.git
cd api-quote-review
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run rebuild
```

After installing the locked packages no server account, API key, network, global CLI, IDE plugin or model is needed. An ordinary writable temporary directory is required. The local subprocesses use stdio.

| Command | What it checks |
| --- | --- |
| `npm test` | Runs the arithmetic and contract tests, then checks that the standalone page is current. No installed packages needed for this step. |
| `npm run verify` | Verifies and cites the four shipped bundles, reads their exact objects via MCP, recomputes the report and compares it with the committed result. |
| `npm run replay` | Searches the shipped image again, exports fresh redacted bundles and checks the same decision. |
| `npm run rebuild` | Builds and exports an image from just the four public source cards, checks both pins, then replays the full workflow. |

Try three levels of evidence. The JSON report contains the exact interval and itemized allocations.

```sh
node tools/replay.mjs price examples/aggregate.json
node tools/replay.mjs price examples/ceiling.json
node tools/replay.mjs price examples/floor.json
```

Expect `NEED_SPLIT`, `B_CHEAPER` and `A_CHEAPER`. Read [the input contract and math](METHOD.md) to try your own synthetic counts. The browser example uses the same arithmetic module.

## What the pack contributes

| Lookup | Returned source | Job |
| --- | --- | --- |
| input counter basis | [meter](cards/meter.md) | Distinguish inclusive input from fresh input before billing. |
| transfer tariff schedule | [tariff](cards/tariff.md) | Supply executable data for both quotes. Rates are read from the pinned card. |
| lost hit allocation | [allocation](cards/allocation.md) | Give the feasible set, the exchange argument and the strict comparison rule. |
| request percentage for operations | [requests](cards/requests.md) | Provide a valid but inapplicable receipt for a different denominator. |

Every search has a portable receipt. An application still has to check which question it answers. The review explicitly tries to substitute the valid request-coverage lookup for the token meter. That step must fail. Then it reads the appropriate cards and calculates the attainable endpoints. No retrieved code is executed.

[Image](evidence/quotes.v5) · [Read policy](evidence/policy.json) · [Pin](evidence/pin.json) · [Commands and evidence chain](VERIFY.md)

```text
sha256     fe15ae4540c2700bc0b3dbbaf26b5d25407773e99f9a6cb60882a8c9638fcb8f
stateRoot  sha256-47bab829e9df52f92f855294fa1d62b13abddc23b0b9ada170aaefd8ef5d203a
```

## Origin

An original Lane 3 entry for the [Knolo Open-Source Challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294). The entrant is the holder of the wlgljh account. With the entrant's authorization, OpenAI Codex created the synthetic case, pack, implementation, tests and documentation and ran the checks. [Apache-2.0](LICENSE) covers this contribution. The Knolo packages and other dependencies retain their own licenses.
