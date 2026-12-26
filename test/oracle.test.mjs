// Brute force all row allocations, with no sorting and no solver internals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { review } from '../src/quote.mjs';
import { sweep } from '../src/sweep.mjs';

const intervals = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 1],
  [1, 2],
  [2, 2],
];
const models = ['east', 'north', 'west'];
const micro = (s) => {
  const [whole, tail = ''] = s.split('.');
  assert.match(tail, /^\d{0,6}$/);
  return Number(whole) * 1000000 + Number(tail.padEnd(6, '0'));
};
const rowRate = (fresh, read) => ({ fresh: String(fresh), read: String(read), output: '3' });

test('every feasible total of 1,944 three-model cases matches both attainable extrema', () => {
  let checked = 0,
    allocations = 0;
  for (const rates of [
    [
      [2, 1],
      [3, 1],
      [8, 1],
    ], // all positive
    [
      [2, 4],
      [4, 4],
      [8, 4],
    ], // mixed signs and zero
    [
      [3, 1],
      [4, 2],
      [7, 5],
    ], // tied marginal costs
  ]) {
    const tariff = { rule: 'tariff', currency: 'USD', per: '1000000', models: {} };
    models.forEach((m, i) => {
      tariff.models[m] = { A: rowRate(3, 2), B: rowRate(...rates[i]) };
    });
    const terms = {
      meter: {
        rule: 'meter',
        basis: ['inclusive', 'fresh'],
        unit: 'cached_input_tokens',
        charges: ['fresh', 'read', 'output'],
      },
      tariff,
      allocation: {
        rule: 'allocation',
        mode: 'bounded_loss',
        newHits: false,
        compare: 'strict_before_rounding',
      },
    };
    for (const l of intervals)
      for (const m of intervals)
        for (const n of intervals) {
          const rows = [l, m, n].map(([floor, ceil], i) => ({
            model: models[i],
            basis: 'fresh',
            input: '1',
            read: '2',
            output: '1',
            lostAtLeast: String(floor),
            lostAtMost: String(ceil),
          }));
          const byTotal = new Map();
          for (let i = l[0]; i <= l[1]; i++)
            for (let j = m[0]; j <= m[1]; j++)
              for (let k = n[0]; k <= n[1]; k++) {
                const bill = [i, j, k].reduce(
                  (s, v, q) => s + (1 + v) * rates[q][0] + (2 - v) * rates[q][1] + 3,
                  0,
                );
                if (!byTotal.has(i + j + k)) byTotal.set(i + j + k, []);
                byTotal.get(i + j + k).push({ bill, loss: [i, j, k].join(',') });
                allocations++;
              }
          for (const [lost, cases] of byTotal) {
            const input = { unit: terms.meter.unit, retained: String(6 - lost), rows };
            const r = review(input, terms);
            const s = sweep(input, terms);
            const q = models.indexOf(s.model);
            const bins = new Map();
            for (const c of cases) {
              const x = BigInt(c.loss.split(',')[q]);
              if (!bins.has(x)) bins.set(x, []);
              bins.get(x).push(c.bill);
            }
            const keys = [...bins.keys()].sort((x, y) => Number(x - y));
            assert.equal(s.left, keys[0]);
            assert.equal(s.right, keys.at(-1));
            assert.equal(s.curve[0].x, s.left);
            assert.equal(s.curve.at(-1).x, s.right);
            assert.equal(s.lastB, keys.filter((x) => Math.max(...bins.get(x)) < 30).at(-1) ?? null);
            assert.equal(s.firstA, keys.find((x) => Math.min(...bins.get(x)) > 30) ?? null);
            for (const x of keys) {
              const exact = s.at(x);
              const bounds = s.point(x);
              assert.equal(micro(exact.low.bUsd), Math.min(...bins.get(x)));
              assert.equal(micro(exact.high.bUsd), Math.max(...bins.get(x)));
              for (const side of ['low', 'high']) {
                assert.equal(bounds[side], BigInt(micro(exact[side].bUsd)) * 1000000n);
                const first = s.curve.filter((v) => v.x <= x).at(-1);
                const last = s.curve.find((v) => v.x >= x);
                if (last.x > first.x) {
                  assert.equal(
                    (bounds[side] - first[side]) * (last.x - first.x),
                    (x - first.x) * (last[side] - first[side]),
                  );
                }
              }
            }
            assert.equal(micro(r.aUsd), 30);
            const min = Math.min(...cases.map((x) => x.bill)),
              max = Math.max(...cases.map((x) => x.bill));
            for (const [branch, expected] of [
              [r.low, min],
              [r.high, max],
            ]) {
              assert.equal(micro(branch.bUsd), expected);
              const split = branch.allocation.map((x) => x.lost).join(',');
              assert.ok(cases.some((v) => v.bill === expected && v.loss === split));
            }
            const answer =
              max < 30
                ? 'B_CHEAPER'
                : min > 30
                  ? 'A_CHEAPER'
                  : min === 30 && max === 30
                    ? 'TIE'
                    : 'NEED_SPLIT';
            assert.equal(r.result, answer);
            checked++;
          }
        }
  }
  assert.equal(checked, 1944);
  assert.equal(allocations, 3000);
});
