import { readFileSync, statSync } from 'node:fs';
import { center, MAX_FILE, openProject } from '../src/project.mjs';
import { hostAnswer } from '../src/answer.mjs';
import { readSheet, SheetProblem } from '../web/sheet.js';
import { verifyExample } from '../web/proof.js';
import { fixture } from './fixture.mjs';

async function main() {
  const args = process.argv.slice(2);
  const machine = args[0] === '--json';
  if (machine) args.shift();
  const sheet = args[0] === '--retained';
  if (args.length !== (sheet ? 3 : 1)) throw Error('usage');
  const path = args.at(-1);
  if (!path || path.startsWith('--')) throw Error('usage');
  const file = statSync(path);
  if (!file.isFile() || file.size > MAX_FILE) throw Error('size');
  const bytes = readFileSync(path);
  const reference = await verifyExample(fixture());
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const { project, x = center(project.axis) } = sheet
    ? readSheet(text, args[1], reference)
    : openProject(text, reference);
  if (machine) {
    console.log(JSON.stringify(hostAnswer(project, reference), null, 2));
    return;
  }
  const r = project.axis.report,
    s = project.axis.at(x);
  console.log('Reference pack and four query replays OK');
  console.log(project.original ? 'Original example' : 'User inputs · arithmetic only');
  console.log('A USD', r.aUsd, '· B USD', r.low.bUsd, 'to', r.high.bUsd, '·', r.result);
  console.log(
    'Simulation',
    project.axis.model,
    'lost',
    String(x),
    '· B USD',
    s.low.bUsd,
    'to',
    s.high.bUsd,
  );
}
try {
  await main();
} catch (e) {
  const messages = new Map([
    [
      'usage',
      'Usage: node tools/check-report.mjs [--json] (case.json | --retained TOKENS quotes.csv)',
    ],
    ['size', 'Expected a local file up to 1 MiB.'],
    ['Saved report differs', 'Saved results disagree with the calculation.'],
    ['Wrong version or pin', 'Report version or pack pin does not match.'],
  ]);
  // Avoid quoting customer input, labels or paths in automated logs.
  console.error(
    e instanceof SheetProblem
      ? e.message
      : (messages.get(e.message) ??
          'Review stopped. Check the reference, input file and counts.'),
  );
  process.exitCode = 1;
}
