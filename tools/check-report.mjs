import { readFileSync, statSync } from 'node:fs';
import { MAX_FILE, openProject } from '../src/project.mjs';
import { hostAnswer } from '../src/answer.mjs';
import { verifyExample } from '../web/proof.js';
import { fixture } from './fixture.mjs';

async function main() {
  const [arg, next, ...other] = process.argv.slice(2);
  const machine = arg === '--json';
  const path = machine ? next : arg;
  if (!path || (!machine && next) || other.length) throw Error('usage');
  const file = statSync(path);
  if (!file.isFile() || file.size > MAX_FILE) throw Error('size');
  const bytes = readFileSync(path);
  const reference = await verifyExample(fixture());
  const { project, x } = openProject(
    new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    reference,
  );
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
    ['usage', 'Usage: node tools/check-report.mjs [--json] case.json'],
    ['size', 'Expected a local JSON file up to 1 MiB.'],
    ['Saved report differs', 'Saved results disagree with the calculation.'],
    ['Wrong version or pin', 'Report version or pack pin does not match.'],
  ]);
  // Avoid quoting customer input, labels or paths in automated logs.
  console.error(
    messages.get(e.message) ?? 'Review stopped. Check the reference, input file and counts.',
  );
  process.exitCode = 1;
}
