import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRule, bindReceipt } from '../src/cards.mjs';
import { review, usd } from '../src/quote.mjs';

const read = (file) =>
  readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const load = (f) => JSON.parse(read(f));
const cards = Object.fromEntries(
  ['allocation', 'meter', 'tariff'].map((k) => [k, parseRule(k, read('cards/' + k + '.md'))]),
);
const sample = () => load('examples/aggregate.json');
const price = (data) => review(data, cards);

test('one retention count admits two opposing itemized bills', () => {
  const r = price(sample());
  assert.deepEqual(r, load('evidence/decision.json').report);
  assert.deepEqual(
    [r.result, r.aUsd, r.low.bUsd, r.high.bUsd],
    ['NEED_SPLIT', '3.90', '3.48', '5.20'],
  );
  assert.deepEqual([r.low.bMinusAUsd, r.high.bMinusAUsd], ['-0.42', '1.30']);
  assert.deepEqual(
    r.low.allocation.map((i) => i.lost),
    ['0', '200000'],
  );
  assert.deepEqual(
    r.high.allocation.map((i) => i.lost),
    ['200000', '0'],
  );
  for (const witness of [r.low, r.high]) {
    assert.equal(
      witness.allocation.reduce((s, x) => s + BigInt(x.retained), 0n),
      1800000n,
    );
    for (const x of witness.allocation)
      assert.equal(BigInt(x.retained) + BigInt(x.freshB), 1200000n);
  }
});

test('stable under input order and equivalent fresh / inclusive metering', () => {
  const other = sample();
  other.rows.reverse();
  Object.assign(other.rows[0], { basis: 'inclusive', input: '1200000' });
  Object.assign(other.rows[1], { basis: 'fresh', input: '200000' });
  assert.deepEqual(price(sample()), price(other));
});

test('a one-token split reverses the comparison while both prices display as $3.90', () => {
  const r = price(sample());
  const cases = [
    ['48837', 'lastBCheaper', '3.8999982', 'B_CHEAPER', 'lostAtMost'],
    ['48838', 'firstACheaper', '3.9000068', 'A_CHEAPER', 'lostAtLeast'],
  ];
  for (const [lost, key, bUsd, winner, bound] of cases) {
    assert.deepEqual(r.next[key], { lost, bUsd });
    assert.equal(Number(bUsd).toFixed(2), '3.90');
    const x = sample();
    x.rows[1][bound] = lost;
    assert.equal(price(x).result, winner);
    Object.assign(x.rows[1], { lostAtLeast: lost, lostAtMost: lost });
    const exact = price(x);
    assert.equal(exact.low.bUsd, bUsd);
    assert.equal(exact.high.bUsd, bUsd);
  }
  assert.equal(r.next.equal, null);
});

test('one-sided bounds in the supplied files are enough to decide', () => {
  const floor = price(load('examples/floor.json'));
  const cap = price(load('examples/ceiling.json'));
  assert.deepEqual([cap.result, cap.high.bUsd], ['B_CHEAPER', '3.8999982']);
  assert.deepEqual([floor.result, floor.low.bUsd], ['A_CHEAPER', '3.9000068']);
});

test('all 200,001 splits checked with an independent direct billing formula', () => {
  // Each integer here is in hundredths of a microdollar, well below 2^53.
  const a = 200000 * 100 + 1000000 * 20 + 50000 * 200 + 200000 * 1000 + 1000000 * 100 + 50000 * 800;
  let lower = 0,
    equal = 0,
    higher = 0,
    lowest = Infinity,
    highest = 0;
  for (let large = 0; large <= 200000; large++) {
    const small = 200000 - large;
    const b =
      (200000 + small) * 100 +
      (1000000 - small) * 10 +
      50000 * 200 +
      (200000 + large) * 1000 +
      (1000000 - large) * 50 +
      50000 * 800;
    lowest = Math.min(lowest, b);
    highest = Math.max(highest, b);
    if (a > b) lower++;
    else if (a < b) higher++;
    else equal++;
  }
  const r = price(sample());
  assert.equal(lowest, Math.round(Number(r.low.bUsd) * 1e8));
  assert.equal(highest, Math.round(Number(r.high.bUsd) * 1e8));
  assert.deepEqual([lower, equal, higher], [48838, 0, 151163]);
  assert.equal(r.next.firstACheaper.lost, String(lower));
});

test('one verified lookup about requests cannot justify a cached-token input', () => {
  const pin = load('evidence/pin.json');
  const bundle = load('evidence/requests.receipt.json');
  assert.ok(bindReceipt('requests', bundle, pin).objectId);
  assert.throws(() => bindReceipt('meter', bundle, pin), /does not answer/);
  const data = sample();
  data.unit = 'requests_with_a_hit';
  assert.throws(() => price(data), /cached input tokens/);
});

test('no hidden fill-ins for bad units, bounds, duplicate models or extra charges', () => {
  for (const update of [
    (x) => {
      x.rows[0].read = '1200001';
    },
    (x) => {
      x.rows[1].lostAtLeast = '200001';
    },
    (x) => {
      x.rows[1].lostAtMost = '1000001';
    },
    (x) => {
      x.rows[1].lostAtMost = null;
    },
    (x) => {
      x.rows[0].output = 0;
    },
    (x) => {
      x.rows[0].input = '-2';
    },
    (x) => {
      x.rows[0].read = '0.7';
    },
    (x) => {
      x.rows[0].read = '1e6';
    },
    (x) => {
      x.rows[0].read = '02';
    },
    (x) => {
      x.rows[1].basis = 'gross';
    },
    (x) => {
      x.rows[0].model = 'large';
    },
    (x) => {
      x.rows[0].model = '__proto__';
    },
    (x) => {
      x.rows[0].writes = '50000';
    },
    (x) => {
      x.rows[1].audio = '100';
    },
    (x) => {
      x.rows = [];
    },
    (x) => {
      x.retained = '2000001';
    },
    (x) => {
      x.retained = '90%';
    },
    (x) => {
      x.currency = 'EUR';
    },
    (x) => {
      delete x.unit;
    },
  ]) {
    const x = sample();
    update(x);
    assert.throws(() => price(x), TypeError);
  }
});

test('unknown contract variants stop instead of guessing an applicable tariff', () => {
  for (const change of [
    (r) => {
      r.tariff.per = '1000';
    },
    (r) => {
      r.tariff.models.large.B.fresh = '0.0000001';
    },
    (r) => {
      r.tariff.currency = 'CNY';
    },
    (r) => {
      delete r.tariff.models.small.A.read;
    },
    (r) => {
      r.allocation.newHits = true;
    },
    (r) => {
      r.meter.unit = 'requests';
    },
  ]) {
    const r = structuredClone(cards);
    change(r);
    assert.throws(() => review(sample(), r), TypeError);
  }
});

test('a tie anywhere in the range prevents a strict winner', () => {
  const c = structuredClone(cards);
  const p = (fresh, read) => ({ fresh, read, output: '0' });
  c.tariff.models.small = { A: p('1', '0.5'), B: p('0', '0') };
  c.tariff.models.large = { A: p('1', '0.5'), B: p('2', '0') };
  const x = {
    unit: 'cached_input_tokens',
    retained: '2',
    rows: ['small', 'large'].map((model) => ({
      model,
      basis: 'fresh',
      input: '0',
      read: '2',
      output: '0',
    })),
  };
  const both = review(x, c);
  assert.equal(both.result, 'NEED_SPLIT');
  assert.deepEqual(both.next.equal, { lost: '1', bUsd: '0.000002' });
  x.rows[1].lostAtMost = '1';
  assert.equal(review(x, c).next.firstACheaper, null);
  assert.equal(review(x, c).result, 'NEED_SPLIT');
  x.rows[1].lostAtLeast = '1';
  assert.equal(review(x, c).result, 'TIE');
  x.rows[1].lostAtMost = '2';
  assert.equal(review(x, c).next.lastBCheaper, null);
});

test('zero reads, large integers and the smallest price increment', () => {
  const c = structuredClone(cards);
  c.tariff.models.small.B.output = '0.000001';
  const row = { model: 'small', basis: 'fresh', input: '0', read: '0', output: '1' };
  const x = { unit: 'cached_input_tokens', retained: '0', rows: [row] };
  assert.equal(review(x, c).low.bUsd, '0.000000000001');
  row.output = '9007199254740993';
  assert.equal(review(x, c).low.bUsd, '9007.199254740993');
  row.output = '0';
  assert.equal(review(x, c).result, 'TIE');
  assert.equal(usd(-1n), '-0.000000000001');
});
