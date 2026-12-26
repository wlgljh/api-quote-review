import { hostAnswer } from '../src/answer.mjs';
import { readReview, diagnostic } from './read-review.mjs';

async function main() {
  const args = process.argv.slice(2);
  const machine = args[0] === '--json';
  if (machine) args.shift();
  const { project, x, reference } = await readReview(args);
  if (machine) {
    console.log(JSON.stringify(hostAnswer(project, reference), null, 2));
    return;
  }
  const r = project.axis.report,
    s = project.axis.at(x);
  console.log('Reference pack and four query replays OK');
  console.log(project.original ? 'Original example' : 'User inputs · arithmetic only');
  console.log('A USD', r.aUsd, '· B USD', r.low.bUsd, 'to', r.high.bUsd, '·', r.result);
  const { bestMeasurement } = hostAnswer(project, reference);
  if (bestMeasurement) {
    console.log(
      'Measure exact lost cached input tokens on row',
      bestMeasurement.row,
      '· Worst remaining B width USD',
      bestMeasurement.worstRemainingWidthUsd,
    );
  }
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
  console.error(
    diagnostic(
      e,
      'Usage: node tools/check-report.mjs [--json] (case.json | --retained TOKENS quotes.csv)',
    ),
  );
  process.exitCode = 1;
}
