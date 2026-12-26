import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { root, text } from '../tools/local.mjs';
import { readReview } from '../tools/read-review.mjs';
import { scenarioReader } from '../src/scenario.mjs';
import { measured, projectOf, exportProject, openProject } from '../src/project.mjs';
import { readingBands, complement } from '../src/readings.mjs';
import { measurementPlan } from '../src/measurement.mjs';
import { threeModelTable } from '../web/sheet.js';

const file = join(root, 'examples/three-models.csv');
const sample = await readReview(['--retained', '2000000', file]);
const rates = (fresh, read, output = 0) => ({
  fresh: String(fresh),
  read: String(read),
  output: String(output),
});

test('one reading fixes the three-model bill, even though the chart row may reveal nothing', () => {
  const { project, reference } = sample;
  assert.equal(
    threeModelTable().trim().replaceAll('\r', ''),
    text(file).trim().replaceAll('\r', ''),
  );
  const { width, best, choices } = measurementPlan(project);
  assert.equal(width, 4000000000000n);
  assert.deepEqual(
    choices.map((r) => r.remaining),
    [0n, width, width],
  );
  assert.equal(best.row, 1);
  assert.equal(project.axis.model, 'model_3');
  const ask = scenarioReader(sample);
  const first = ask();
  assert.deepEqual(first.asLoaded.bestMeasurement, {
    row: 1,
    measure: 'exact_lost_cached_input_tokens',
    minimum: '0',
    maximum: '1000000',
    objective: 'minimize_worst_case_b_bill_width',
    currentWidthUsd: '4.00',
    worstRemainingWidthUsd: '0.00',
  });
  assert.equal(first.asLoaded.followUp.row, 3);
  const check = (row, count) =>
    ask([{ row, relation: 'exactly', lostCachedInputTokens: String(count) }]).whatIf;
  assert.equal(check(3, 0).decision, 'NEED_SPLIT');
  for (const [n, answer, cost] of [
    [499999, 'A_CHEAPER', '7.000004'],
    [500000, 'TIE', '7.00'],
    [500001, 'B_CHEAPER', '6.999996'],
    [600000, 'B_CHEAPER', '6.60'],
  ]) {
    const q = measured(project, 'exact', BigInt(n), reference, best.model);
    assert.equal(q.axis.report.result, answer);
    const response = check(1, n);
    assert.equal(response.decision, answer);
    assert.equal(response.bestMeasurement, undefined);
    assert.deepEqual(response.bUsd, { minimum: cost, maximum: cost });
    assert.equal(measurementPlan(q), null);
    const saved = exportProject(q, q.axis.left);
    assert.deepEqual(openProject(JSON.stringify(saved), reference).project.input, q.input);
  }
  assert.equal(
    measured(project, 'min', 500001n, reference, best.model).axis.report.result,
    'B_CHEAPER',
  );
  assert.equal(
    measured(project, 'max', 499999n, reference, best.model).axis.report.result,
    'A_CHEAPER',
  );
  assert.throws(() => measured(project, 'exact', 3n, reference, 'missing'), /row/);
  assert.throws(
    () => measured(project, 'exact', 1000001n, reference, best.model),
    /Infeasible/,
  );
  assert.deepEqual(ask(), first);
});

// Independent oracle. Visit every feasible allocation, grouping first by the
// aggregate and then by each possible single-row reading. Bills in this test
// are small whole microdollars. No sorting, midpoint formula or solver calls
// are used to compute the expected widths.
test('every row and every reading of small bounded workloads agrees with enumeration', (t) => {
  let trials = 0,
    readings = 0,
    allocations = 0,
    ambiguous = 0;
  const spread = (numbers) => Math.max(...numbers) - Math.min(...numbers);
  const pico = (amount) => BigInt(amount) * 1000000n;
  const slopes = [
    [-5, 3, 3, -2, 0],
    [0, 1, 2, 6, 9],
    [7, 7, -1, 0, 3],
    [1, 1, 1, 1, 1],
    [0, 0, 0, -5, 4],
    [-4, -1, -3, -7, -6],
  ];
  for (const n of [3, 4, 5])
    for (const d of slopes)
      for (let seed = 0; seed < 20; seed++) {
        const rows = Array.from({ length: n }, (_, i) => {
          const lo = (seed + i * 2) % 3;
          const cap = seed < 4 ? (i + seed) % 4 : 1 + ((seed * (i + 2) + i * i) % 3);
          return {
            model: 'row_' + i,
            basis: 'fresh',
            input: '0',
            read: String(lo + cap + 1),
            output: i === 0 ? '1' : '0',
            lostAtLeast: String(lo),
            lostAtMost: String(lo + cap),
          };
        });
        const total = rows.reduce((sum, r) => sum + Number(r.read), 0);
        const cases = new Map();
        function visit(path, lost, cost) {
          const i = path.length;
          if (i === n) {
            if (!cases.has(lost)) cases.set(lost, []);
            cases.get(lost).push({ path, cost });
            allocations++;
            return;
          }
          for (let v = Number(rows[i].lostAtLeast); v <= Number(rows[i].lostAtMost); v++) {
            visit([...path, v], lost + v, cost + 10 * Number(rows[i].read) + d[i] * v);
          }
        }
        visit([], 0, 0);
        for (const [lost, all] of cases) {
          trials++;
          const bills = all.map((z) => z.cost);
          // Place A inside every nontrivial interval so it needs a measurement.
          const a = Math.floor((Math.min(...bills) + Math.max(...bills)) / 2);
          const prices = Object.fromEntries(
            rows.map((r, i) => [
              r.model,
              {
                A: rates(0, 0, i === 0 ? a : 0),
                B: rates(10 + d[i], 10),
              },
            ]),
          );
          const input = { rows, unit: 'cached_input_tokens', retained: String(total - lost) };
          const p = projectOf(input, prices, {}, sample.reference);
          const plan = measurementPlan(p);
          const free = rows.filter((r) => r.lostAtLeast !== r.lostAtMost).length;
          if (!spread(bills) || free < 3) {
            assert.equal(plan, null);
            continue;
          }
          ambiguous++;
          assert.equal(plan.choices.length, free);
          assert.equal(plan.width, pico(spread(bills)));
          let optimum = Infinity;
          for (const r of plan.choices) {
            const groups = new Map();
            for (const z of all) {
              const value = z.path[r.row - 1];
              if (!groups.has(value)) groups.set(value, []);
              groups.get(value).push(z.cost);
            }
            // Independently classify all exact readings on any selected row,
            // including cases where B is cheaper as this row loses MORE.
            const read = BigInt(rows[r.row - 1].read);
            for (const unit of ['lost', 'retained']) {
              const bands = readingBands(p, r.model, unit);
              let seen = 0;
              for (const [index, b] of bands.entries()) {
                if (index) {
                  assert.equal(b.lo, bands[index - 1].hi + 1n);
                  assert.notEqual(b.decision, bands[index - 1].decision);
                }
                assert.ok(b.lo <= b.hi);
                for (let v = b.lo; v <= b.hi; v++) {
                  const values = groups.get(Number(unit === 'lost' ? v : read - v));
                  const expected = values.every((t) => t < a)
                    ? 'B_CHEAPER'
                    : values.every((t) => t > a)
                      ? 'A_CHEAPER'
                      : values.every((t) => t === a)
                        ? 'TIE'
                        : 'NEED_SPLIT';
                  assert.equal(b.decision, expected);
                  seen++;
                }
              }
              assert.equal(seen, groups.size);
            }
            readings += groups.size;
            assert.equal(rows[r.row - 1].model, r.model);
            assert.equal(r.left, BigInt(Math.min(...groups.keys())));
            assert.equal(r.right, BigInt(Math.max(...groups.keys())));
            const worst = Math.max(...[...groups.values()].map(spread));
            assert.equal(r.remaining, pico(worst));
            optimum = Math.min(optimum, worst);
          }
          assert.equal(plan.best.remaining, pico(optimum));
          const pivot = plan.choices.find((r) => r.model === p.axis.model);
          if (pivot.remaining === plan.best.remaining) assert.equal(plan.best, pivot);
        }
      }
  t.diagnostic(JSON.stringify({ trials, allocations, ambiguous, readings }));
  assert.ok(ambiguous > 1000 && readings > 10000);
});

test('an interior price row can beat both extremes and huge token counts stay exact', () => {
  const large = 10n ** 23n + 1n;
  const sizes = [1n, large, large, 1n];
  const ids = sizes.map((_, i) => 'm' + i);
  const rows = ids.map((model, i) => ({
    model,
    read: String(sizes[i]),
    basis: 'fresh',
    input: '0',
    output: '0',
  }));
  const prices = Object.fromEntries(
    ids.map((id, i) => [
      id,
      {
        A: rates(0, 3),
        B: rates([0, 1, 10, 11][i], 0),
      },
    ]),
  );
  const input = { rows, unit: 'cached_input_tokens', retained: String(large + 1n) };
  const plan = measurementPlan(projectOf(input, prices, {}, sample.reference));
  assert.equal(plan.best.row, 2);
  assert.equal(plan.best.remaining, 11n * 1000000n);
  assert.equal(plan.choices[0].remaining, (9n * large + 1n) * 1000000n);
  assert.equal(plan.choices[3].remaining, (9n * large + 1n) * 1000000n);
  assert.equal(plan.best.right, large);
});

test('retained limits reverse their inequality and counter without rounding', () => {
  const total = 10n ** 24n - 1n;
  for (const kind of ['min', 'max', 'exact']) {
    for (const n of [0n, 1n, total - 1n, total]) {
      const flip = complement(total, kind, n);
      assert.deepEqual(complement(total, flip.kind, flip.n), { kind, n });
      assert.equal(flip.n + n, total);
      assert.equal(flip.kind, kind === 'min' ? 'max' : kind === 'max' ? 'min' : 'exact');
    }
  }
  assert.throws(() => complement(total, 'min', total + 1n));
  assert.throws(() => complement(total, 'max', -1n));
  assert.throws(() => complement(total, 'exact', 12));
  assert.throws(() => complement(total, 'about', 5n));
  assert.throws(() => readingBands(sample.project, 'model_5'));
  assert.throws(() => readingBands(sample.project, 'model_1', 'requests'));
});

test('the cheapest row flips direction and preserves an exact single-token tie', () => {
  const retained = readingBands(sample.project, 'model_1', 'retained');
  assert.deepEqual(retained, [
    { lo: 0n, hi: 499999n, decision: 'B_CHEAPER' },
    { lo: 500000n, hi: 500000n, decision: 'TIE' },
    { lo: 500001n, hi: 1000000n, decision: 'A_CHEAPER' },
  ]);
  assert.deepEqual(readingBands(sample.project, 'model_3', 'lost'), [
    { lo: 0n, hi: 500000n, decision: 'NEED_SPLIT' },
    { lo: 500001n, hi: 1000000n, decision: 'A_CHEAPER' },
  ]);
});

test('adjacent retained counts name opposite winners even when both round to the same cent', async () => {
  const example = await readReview([join(root, 'examples/aggregate.json')]);
  assert.deepEqual(readingBands(example.project, 'large', 'retained'), [
    { lo: 800000n, hi: 951162n, decision: 'A_CHEAPER' },
    { lo: 951163n, hi: 1000000n, decision: 'B_CHEAPER' },
  ]);
  const ask = scenarioReader(example);
  const low = ask([{ row: 2, relation: 'at_most', lostCachedInputTokens: '48837' }]).whatIf;
  assert.deepEqual(low.bUsd, { minimum: '3.48', maximum: '3.8999982' });
  assert.equal(low.decision, 'B_CHEAPER');
});

test('both ends can favor B while one interior reading still permits a tie', async () => {
  const saved = await readReview(['--retained', '3000000', join(root, 'examples/middle.csv')]);
  for (const counter of ['lost', 'retained']) {
    assert.deepEqual(readingBands(saved.project, 'model_2', counter), [
      { lo: 0n, hi: 999999n, decision: 'B_CHEAPER' },
      { lo: 1000000n, hi: 1000000n, decision: 'NEED_SPLIT' },
      { lo: 1000001n, hi: 2000000n, decision: 'B_CHEAPER' },
    ]);
  }
  const ask = scenarioReader(saved);
  for (const [n, relation, decision, max] of [
    ['0', 'exactly', 'B_CHEAPER', '4.00'],
    ['1000000', 'exactly', 'NEED_SPLIT', '5.00'],
    ['2000000', 'exactly', 'B_CHEAPER', '4.00'],
    ['1500000', 'at_most', 'NEED_SPLIT', '5.00'],
    ['1000001', 'at_least', 'B_CHEAPER', '4.999999'],
  ]) {
    const q = ask([], [{ row: 2, relation, retainedCachedInputTokens: n }]);
    assert.equal(q.whatIf.decision, decision);
    assert.equal(q.whatIf.bUsd.maximum, max);
  }
});

test('band intersections are exact at 24 digits, including reversed and integral crossings', () => {
  for (const total of [10n ** 23n, 10n ** 23n + 1n, 10n ** 23n + 2n]) {
    const rows = ['cheap', 'dear'].map((model) => ({
      model,
      basis: 'fresh',
      input: '0',
      read: String(total),
      output: '0',
    }));
    const prices = {
      cheap: { A: rates(0, 1), B: rates(0, 0) },
      dear: { A: rates(0, 0), B: rates(3, 0) },
    };
    const p = projectOf(
      { rows, unit: 'cached_input_tokens', retained: String(total) },
      prices,
      {},
      sample.reference,
    );
    const bands = [
      { lo: 0n, hi: (total - 1n) / 3n, decision: 'B_CHEAPER' },
      ...(total % 3n ? [] : [{ lo: total / 3n, hi: total / 3n, decision: 'TIE' }]),
      { lo: total / 3n + 1n, hi: total, decision: 'A_CHEAPER' },
    ];
    assert.deepEqual(readingBands(p, 'dear', 'lost'), bands);
    assert.deepEqual(readingBands(p, 'cheap', 'retained'), bands);
    assert.deepEqual(
      readingBands(p, 'cheap', 'lost'),
      [...bands]
        .reverse()
        .map((r) => ({ lo: total - r.hi, hi: total - r.lo, decision: r.decision })),
    );
  }
});
