import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { scenarioReader } from '../src/scenario.mjs';
import { diagnostic, readReview } from './read-review.mjs';

const common = {
  row: z
    .number()
    .int()
    .min(1)
    .max(128)
    .describe('One-based data row in the loaded file, excluding the header.'),
  relation: z.enum(['exactly', 'at_least', 'at_most']),
};
const tokens = z.string().regex(/^(0|[1-9][0-9]{0,23})$/);
const condition = z.strictObject({
  ...common,
  lostCachedInputTokens: tokens.describe(
    'Whole tokens lost on B for this row. No requests or percentages.',
  ),
});
const retainedCondition = z.strictObject({
  ...common,
  retainedCachedInputTokens: tokens.describe(
    'Original cached input tokens retained on B for this row. Never a loss or a request count.',
  ),
});

// Never propagate paths, model names or raw exceptions to the host.
const diagnostics = new Map([
  ['Too many conditions', 'Use up to 256 conditions across ifLost and ifRetained combined.'],
  ['Retained exceeds reads', 'Retained count exceeds the original cached tokens for that row.'],
  ['Unknown row', 'Unknown row. Number data rows from 1, skipping the header.'],
  ['Loss exceeds reads', 'The loss count exceeds the original cached tokens for that row.'],
  [
    'Impossible row bounds',
    'These assumptions conflict with each other or an existing row limit.',
  ],
  [
    'Infeasible retained count',
    'These conditions cannot account for the original total loss together. Check the other rows.',
  ],
]);

function serverFor(review) {
  const server = new McpServer({ name: 'api-quote-review', version: '1.2.0' });
  server.registerTool(
    'review_api_quote',
    {
      title: 'Compare API quotes under cache loss',
      description: [
        'Call with {} first. Returns exact USD ranges for one operator-selected local file.',
        'Only asLoaded describes the file. For NEED_SPLIT ask for the exact lost-token count on bestMeasurement.row if present, otherwise followUp.row.',
        'bestMeasurement minimizes worst-case remaining bill width. Use followUp thresholds only on followUp.row, which can differ.',
        'Use ifLost for losses and ifRetained for retained counts. Repeat all assumptions each call, up to 256 in total.',
        'whatIf.conditions lists equivalent losses, in ifLost then ifRetained order. A threshold is not an observation.',
        'Knolo receipts bind rules and fictional reference rates only. Usage and actual vendor prices are unverified.',
      ].join(' '),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: z.strictObject({
        ifLost: z
          .array(condition)
          .min(1)
          .max(256)
          .optional()
          .describe(
            'Loss assumptions for the indicated rows. Omit both lists for the original comparison.',
          ),
        ifRetained: z
          .array(retainedCondition)
          .min(1)
          .max(256)
          .optional()
          .describe(
            'Retained counts on B, intersected with any loss assumptions. Use a count per row.',
          ),
      }),
    },
    ({ ifLost, ifRetained }) => {
      try {
        const result = review(ifLost, ifRetained);
        return {
          content: [{ type: 'text', text: JSON.stringify(result) }],
          structuredContent: result,
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                diagnostics.get(error.message) ??
                'Cannot price this scenario. Call with {} to review the original comparison.',
            },
          ],
        };
      }
    },
  );
  return server;
}

try {
  const args = process.argv.slice(2);
  const config = args[0] === '--config';
  if (config) args.shift();
  const loaded = await readReview(args);
  if (config) {
    // Operator-only preview. The tool itself cannot emit paths or set up a host.
    const data = resolve(args.at(-1));
    const launch = {
      command: process.execPath,
      args: [fileURLToPath(import.meta.url), ...args.slice(0, -1), data],
    };
    console.log(JSON.stringify({ mcpServers: { 'api-quote-review': launch } }, null, 2));
  } else {
    const review = scenarioReader(loaded);
    serveStdio(() => serverFor(review));
  }
} catch (e) {
  console.error(
    diagnostic(
      e,
      'Usage: node tools/quote-mcp.mjs [--config] (case.json | --retained TOKENS quotes.csv)',
    ),
  );
  process.exitCode = 1;
}
