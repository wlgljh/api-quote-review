import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyExample, rejectRequests } from '../web/proof.js';
import { fixture } from '../tools/fixture.mjs';
import { usingCard, openProject, projectOf, exportProject, MAX_FILE } from '../src/project.mjs';
import {
  validate,
  integer,
  price,
  draftOf,
  add,
  readTotal,
  changeBasis,
} from '../web/edit-model.js';
import { csv } from '../web/export.js';
import { breakdown, summary } from '../web/detail.js';
import { track } from '../web/chart.js';
import { pct } from '../web/ui.js';
import { pico } from '../src/sweep.mjs';
import { hostAnswer } from '../src/answer.mjs';
import { spawnSync } from 'node:child_process';
import { root } from '../tools/local.mjs';

const proof = await verifyExample(fixture());
const sample = usingCard(proof.example, proof);
const saved = (p = sample, x = 48837n) => JSON.stringify(exportProject(p, x, 'high'));
const ints = '9'.repeat(24);

test('host output explains the aggregate decision without claiming a certified bill', () => {
  const answer = hostAnswer(sample, proof);
  assert.equal(answer.decision, 'NEED_SPLIT');
  assert.equal(answer.followUp.sufficientForBAtMost, '48837');
  assert.equal(answer.followUp.sufficientForAAtLeast, '48838');
  assert.equal(answer.reference.receipts.requests.role, 'excluded_request_unit');
  assert.equal(answer.usageAttested, false);
  const d = draftOf(sample);
  d.rows[0].label = 'a private name';
  d.rows[0].A_output = '22';
  const v = hostAnswer(validate(d, proof).project, proof);
  assert.equal(v.reference.receipts.tariff.role, 'reference_only');
  assert.equal(v.vendorPricesAttested, false);
  assert.doesNotMatch(JSON.stringify(v), /private name/);
  const run = (file) =>
    spawnSync(process.execPath, ['tools/check-report.mjs', '--json', file], {
      cwd: root,
      encoding: 'utf8',
    });
  assert.deepEqual(JSON.parse(run('examples/aggregate.json').stdout), answer);
  assert.equal(JSON.parse(run('examples/floor.json').stdout).followUp, null);
  const wrong = run('examples/no-such-private-file.json');
  assert.equal(wrong.status, 1);
  assert.equal(wrong.stdout, '');
  assert.doesNotMatch(wrong.stderr, /private-file/);
});

test('replay the four checked-in bundle bytes, bind their objects and reject the wrong unit', () => {
  assert.equal(proof.bytes.length, 8113);
  assert.equal(Object.keys(proof.cards).length, 4);
  for (const card of Object.values(proof.cards)) {
    assert.match(card.body, /^# /);
    assert.equal(card.verified.integrity, 'record-and-replay');
    assert.equal(card.verified.redactedCaller, true);
    assert.equal(card.verified.decision, 'allow');
  }
  assert.equal(rejectRequests(proof.example, proof.terms, proof.cards.requests.rule), true);
  assert.equal(sample.original, true);
  assert.equal(sample.fromCard, true);
  assert.equal(sample.axis.lastB, 48837n);
  assert.equal(sample.axis.firstA, 48838n);
  assert.equal(sample.axis.at(48838n).result, 'A_CHEAPER');
  assert.equal(sample.axis.at(48837n).result, 'B_CHEAPER');
});

test('a missing pack, swapped lookup, changed citation bytes or stale reference cannot claim success', async () => {
  for (const alter of [
    (f) => {
      f.image = '';
    },
    (f) => {
      f.pin.stateRoot = 'wrong';
    },
    (f) => {
      f.receipts.meter = f.receipts.requests;
    },
    (f) => {
      f.receipts.tariff += '\n';
    },
    (f) => {
      delete f.verification.allocation;
    },
    (f) => {
      f.decision.bindings.meter.objectId = 'wrong';
    },
    (f) => {
      f.decision.report.low.allocation[0].bUsd = '0.00';
    },
    (f) => {
      f.example.retained = '2000000';
    },
  ]) {
    const f = fixture();
    alter(f);
    await assert.rejects(verifyExample(f));
  }
});

test('saved projects restore precision, the selected side and the saved input scope', () => {
  const { project: other, x, edge } = openProject(saved(), proof);
  assert.equal(other.original, true);
  assert.equal(x, 48837n);
  assert.equal(edge, 'high');
  assert.deepEqual(other.axis.report, sample.axis.report);
  assert.equal(saved(other, x), saved());
  const demo = openProject('\uFEFF' + JSON.stringify(proof.example), proof);
  assert.equal(demo.x, 100000n);
  const custom = draftOf(sample);
  custom.rows[0].B_read = '0.000001';
  custom.rows[1].label = '大模型“测试”';
  const p = validate(custom, proof).project;
  assert.equal(p.original, false);
  assert.equal(p.fromCard, false);
  const restored = openProject(saved(p), proof);
  assert.deepEqual(restored.project.labels, p.labels);
  assert.equal(restored.project.terms.tariff.models.small.B.read, '0.000001');
  assert.equal(proof.terms.tariff.models.small.B.read, '0.10');
});

test('recompute imports and reject any disagreement or unsupported field', () => {
  for (const alter of [
    (d) => {
      d.schema = 'other';
    },
    (d) => {
      d.input.unit = 'requests_with_a_hit';
    },
    (d) => {
      d.pin.sha256 = 'different';
    },
    (d) => {
      d.report.result = 'TIE';
    },
    (d) => {
      d.simulation.lost = '-1';
    },
    (d) => {
      d.simulation.edge = 'middle';
    },
    (d) => {
      d.simulation.report.low.allocation[0].retained = '99';
    },
    (d) => {
      d.prices.extra = d.prices.large;
    },
    (d) => {
      d.prices.large.A.read = '0.55';
    },
    (d) => {
      d.labels.large = 'small';
    },
    (d) => {
      d.labels.large = 'a\u202eb';
    },
    (d) => {
      d.labels.unused = 'x';
    },
    (d) => {
      d.extra = 'ignored?';
    },
    (d) => {
      d.input.rows = [];
    },
    (d) => {
      d.simulation.lost = '200001';
    },
    (d) => {
      d.labels = JSON.parse('{"__proto__":"oops"}');
    },
  ]) {
    const d = JSON.parse(saved());
    alter(d);
    assert.throws(() => openProject(JSON.stringify(d), proof));
  }
  for (const s of [
    'null',
    '[]',
    '{}',
    '<html>',
    ' '.repeat(MAX_FILE + 1),
    '三'.repeat(MAX_FILE / 2),
  ])
    assert.throws(() => openProject(s, proof));
});

test('do not guess units or decimal separators', () => {
  assert.equal(integer(' ００１，０００ '), '1000');
  assert.equal(integer(ints), ints);
  assert.equal(price(' .１２ '), '0.12');
  assert.equal(price('0999999999.000033'), '999999999.000033');
  for (const s of [
    '',
    '1-2',
    '-1',
    '+3',
    'hi',
    '1e3',
    '9,90',
    '1 00',
    '90%',
    '4_4',
    'NaN',
    'Infinity',
  ]) {
    assert.equal(price(s), null);
    assert.equal(integer(s), null);
  }
  assert.equal(integer('1.0'), null);
  assert.equal(integer(ints + '0'), null);
  assert.equal(price('1,234'), null);
  assert.equal(price('0.0000001'), null);
  assert.equal(price('1000000000'), null);
  assert.equal(pct('0', '0'), '—');
  assert.equal(pct('1800000', '2000000'), '90%');
  assert.equal(pct('1', '1000000'), '<0.1%');
  assert.equal(pct('1000000', '1000001'), '>99.9%');
  assert.equal(pct('1', '3'), '≈33.3%');
});

test('changing input convention preserves a complete workload and refuses negative counts', () => {
  const d = draftOf(sample);
  assert.ok(changeBasis(d.rows[0], 'fresh'));
  assert.equal(d.rows[0].input, '200000');
  assert.ok(changeBasis(d.rows[1], 'inclusive'));
  assert.equal(d.rows[1].input, '1200000');
  assert.deepEqual(validate(d, proof).project.axis.report, sample.axis.report);
  d.rows[1].input = '0';
  assert.equal(changeBasis(d.rows[1], 'fresh'), false);
  assert.equal(d.rows[1].basis, 'inclusive');
  assert.equal(d.rows[1].input, '0');
  assert.ok(validate(d, proof).errors.has('large-input'));
  assert.equal(readTotal(d), 2000000n);
  d.rows[1].read = '';
  assert.equal(readTotal(d), null);
});

test('diagnose each invalid field and reject infeasible combinations', () => {
  const d = draftOf(sample);
  Object.assign(d.rows[0], { A_fresh: '', B_read: '1.0000000', lostAtLeast: '1000001' });
  Object.assign(d.rows[1], { lostAtLeast: '51', lostAtMost: '50', label: 'small' });
  const { errors } = validate(d, proof);
  assert.deepEqual(
    [...errors.keys()].sort(),
    [
      'small-A_fresh',
      'small-B_read',
      'small-lostAtLeast',
      'large-lostAtMost',
      'large-label',
    ].sort(),
  );
  const constrained = draftOf(sample);
  constrained.rows[0].lostAtMost = '1000';
  constrained.rows[1].lostAtMost = '1000';
  assert.match(validate(constrained, proof).errors.get('kept'), /1,998,000/);
  constrained.kept = '1998000';
  const { axis } = validate(constrained, proof).project;
  assert.equal(axis.left, axis.right);
  assert.equal(axis.at(axis.left).low.bUsd, '3.3104');
});

test('supports 128 models, negative displacement, and exact 24-digit coordinates', () => {
  const d = draftOf(sample);
  for (const row of d.rows)
    Object.assign(row, {
      input: '0',
      read: ints,
      basis: 'fresh',
      output: '0',
      B_fresh: '0',
      B_read: '0.000001',
    });
  d.kept = ints;
  const p = validate(d, proof).project;
  assert.equal(p.axis.left, 0n);
  assert.equal(p.axis.right, BigInt(ints));
  assert.equal(p.axis.report.low.bUsd, '999999999999.999999999999');
  const x = BigInt(ints) - 123n;
  assert.equal(openProject(saved(p, x), proof).x, x);
  const picker = track(p.axis, x);
  assert.equal(picker.read('0'), 0n);
  assert.equal(picker.read(picker.steps), BigInt(ints));
  assert.equal(p.axis.at(x).low.bUsd, p.axis.report.low.bUsd);
  for (let i = 2; i < 128; i++) {
    const row = add(d);
    Object.assign(row, d.rows[0], { key: row.key });
  }
  assert.equal(add(d), undefined);
  const big = validate(d, proof).project;
  assert.equal(big.axis.report.low.allocation.length, 128);
  const stored = saved(big, big.axis.left);
  assert.ok(Buffer.byteLength(stored) < MAX_FILE);
  assert.ok(openProject(stored, proof));
});

test('a single row, zero charges, zero reads and a fixed interval have meaningful outcomes', () => {
  const d = draftOf(sample);
  d.rows.pop();
  d.kept = '0';
  d.rows[0].read = '0';
  d.rows[0].input = '0';
  d.rows[0].output = '0';
  const p = validate(d, proof).project;
  assert.equal(p.axis.report.result, 'TIE');
  assert.equal(p.axis.left, p.axis.right);
  assert.equal(track(p.axis, 0n).read('0'), 0n);
  assert.throws(() => p.axis.at(1n));
  assert.ok(openProject(saved(p, 0n), proof));
});

test('every charge line adds up, signed differences survive CSV, and formulas in labels stay text', () => {
  const p = projectOf(
    sample.input,
    sample.terms.tariff.models,
    { large: '=1+1', small: '安全,"示例"' },
    proof,
  );
  const r = p.axis.at(48837n);
  for (const row of breakdown(p, r.low)) {
    assert.equal(
      row.terms.reduce((sum, v) => sum + pico(v.ca), 0n),
      pico(row.v.aUsd),
    );
    assert.equal(
      row.terms.reduce((sum, v) => sum + pico(v.cb), 0n),
      pico(row.v.bUsd),
    );
  }
  const raw = csv(p, 48837n, r, 'low');
  assert.match(raw, /"'=1\+1"/);
  assert.match(raw, /"安全,""示例"""/);
  assert.match(raw, /"3\.8999982"/);
  assert.equal(raw.trim().split(/\r\n/).length, 3);
  assert.match(summary(p, 48837n, r), /0\.0000018/);
});

test('JSON rejects repeated fields even if one spelling is escaped or the values agree', () => {
  const raw = JSON.stringify(sample.input);
  for (const corrupt of [
    raw.replace('"retained":', '"retained":"0","retained":'),
    raw.replace('"read":', '"re\\u0061d" \r\n \t : "0", "read":'),
    saved().replace('"prices":', '"prices":null,"prices":'),
    saved().replace('"output":', '"output":"50000","output":'),
    saved().replace('"lost":', '"lost":"48837","lost":'),
  ]) {
    // Ordinary parsing would have silently accepted all five.
    assert.ok(openProject(JSON.stringify(JSON.parse(corrupt)), proof));
    assert.throws(() => openProject(corrupt, proof), /Duplicate JSON key/);
  }
  const tricky = 'literal "model": {} \\\\ \\u0041 , "model": 🍏';
  const renamed = projectOf(sample.input, sample.terms.tariff.models, { small: tricky }, proof);
  const { project } = openProject(
    '\uFEFF' + JSON.stringify(JSON.parse(saved(renamed)), null, 2),
    proof,
  );
  assert.equal(project.labels.small, tricky);
});
