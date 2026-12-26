# Verify the pack and the decision

This repository uses the challenge versions of [Knolo](https://github.com/HiveForensics-AI/knolo-core). Box 0.1.2 builds and exports the image, MCP 0.2.4 serves it over stdio, CLI 6.2.11 mounts and checks it, and Core 6.2.4 is locked in [package-lock.json](package-lock.json). No install scripts are needed.

## Inspect one portable bundle

After `npm ci --ignore-scripts --no-audit --no-fund`, these commands use the local CLI. They do not require a registry account, API key, separate server or a previous audit directory.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs verify evidence/quotes.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/tariff.receipt.json --pack evidence/quotes.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/tariff.receipt.json --pack evidence/quotes.v5
```

Compare both JSON results with [verification.json](evidence/verification.json) under `tariff`. The same checks work for `allocation`, `meter` and `requests`. The last one describes a different metric. It should verify successfully.

## Trace a decision

1. [local.mjs](tools/local.mjs) stages only four named Markdown files in an isolated temporary home. The Box configuration uses only the files scope. The skills, memory and transcript roots are empty. It builds, exports under Apache-2.0, checks the exported bytes and mounts the image on a fresh local receiver using the supplied read policy.
2. [replay.mjs](tools/replay.mjs) checks the mount with `knolo_verify`. In replay and rebuild mode it runs four `knolo_search` calls with [the listed queries](src/cards.mjs). Every query must have exactly one hit. It exports each hit's receipt with `knolo receipt export <id> --config <reader> --out <file> --redact`. All search terms are public and synthetic.
3. In verify mode the same runner starts at the shipped bundles. It runs `receipt verify` and `receipt cite`, confirms the allowed decision and local pins, and compares the outputs with the recorded JSON. The caller was redacted. Query text, object references and a synthetic reader principal remain visible.
4. [cards.mjs](src/cards.mjs) checks the query role. A valid request-coverage receipt is deliberately offered as a token meter and must be refused. No bytes or signatures are altered. With the right role the runner calls `knolo_get` for the returned object at the verified state root. It checks the card against the source and reads one JSON fragment as data.
5. [quote.mjs](src/quote.mjs) checks the three applicable rules and computes both attainable itemized bills. [decision.json](evidence/decision.json) records the roots, object IDs and numeric result. The request-coverage lookup is included as a negative control. The other three determine the calculation.

Receipts establish the lookup and replay under this local policy. They cannot establish that an input summary reflects real usage, that an offer applies to a customer, or that the arithmetic is right. Review the assumptions and run the [independent tests](test).

## Check the standalone page

[The web verifier](web/proof.js) uses the same Core version directly. It decodes the embedded image, checks the byte identifier and state root, runs `verifyKnoloReceiptBundleV1` on each record, and checks its redacted reader role, query, object and result root. Web Crypto computes the digest of each original receipt file. The application compares the verification result and citation fields with the saved CLI output. It reads the returned objects from the image and requires a match to the complete original report. Failure leaves the calculator unavailable.

Use **Evidence** to inspect the exact objects, download the pack or individual receipts, and repeat the check. The page can replay existing records without a live MCP service. Use the CLI for a fresh mount, search, receipt export or independent `cite` invocation. The page, its expected values and the bundled code arrive together. For an independent trust anchor, check the pin against the published submission.

Run `npm run site` after editing the modules. [The builder](tools/site.mjs) bundles only the application and the required parts of Core. It includes the license and notice, sets a script hash and denies page-initiated network connections. `npm test` verifies the generated HTML and both figures against a clean in-memory build. DOM tests use jsdom and axe-core. They cover interactions, error states and accessible names. Real-device layout, clipboard permissions and print dialogs still depend on the browser.

Upstream workflow references include [sharing and mounting a pack](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and the [portable receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md).

## Stable and variable fields

The image hash, state root, card text, object IDs, result roots and computed output must match on a new run. A new search generates fresh receipt IDs, timing metadata and bundle digests. Compare citations with their *own* bundles. The CLI verifies saved bundles without regenerating them.

To make a separate authoring copy in an absent directory, run `node tools/replay.mjs pack output`. This writes the pack, public policy, four redacted bundles, a report and the CLI outputs. It refuses an existing destination. Keep the new set together. The source files and [pin](evidence/pin.json) in this repository are for the included example.

## Reproduction notes

The saved bundle check and fresh image rebuild ran on Windows with Node 24.14.1 and Ubuntu under WSL with Node 22.22.0. On a mounted Windows drive each CLI start may be slow. Each individual MCP exchange has a deadline, so time spent running another CLI between exchanges does not consume the next request's budget.
