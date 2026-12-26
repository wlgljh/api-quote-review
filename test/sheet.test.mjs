import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { text, root } from '../tools/local.mjs';
import { fixture } from '../tools/fixture.mjs';
import { verifyExample } from '../web/proof.js';
import { exampleTable, readSheet, SheetProblem } from '../web/sheet.js';
import { validate, draftOf } from '../web/edit-model.js';
import { hostAnswer } from '../src/answer.mjs';
import { MAX_FILE, exportProject, openProject } from '../src/project.mjs';
import { csv } from '../web/export.js';

const reference = await verifyExample(fixture());
const template = text(join(root, 'examples/quotes.csv'));
const parse = (body, kept = '1800000') => readSheet(body, kept, reference);
const lines = template.trimEnd().split('\n');
function replace(row, column, value) {
  const x = lines.map((line) => line.split(','));
  x[row - 1][column - 1] = value;
  return x.map((r) => r.join(',')).join('\n');
}

test('a CSV, the editable form and an independent report use identical exact totals', () => {
  assert.equal(exampleTable().replaceAll('\r\n', '\n').trimEnd(), template.trimEnd());
  const { project: p } = parse('\uFEFF' + exampleTable(), '１，８００，０００');
  assert.equal(p.original, false);
  assert.equal(p.fromCard, false);
  assert.deepEqual(
    p.input.rows.map(({ basis }) => basis),
    ['inclusive', 'fresh'],
  );
  const answer = hostAnswer(p, reference);
  assert.equal(answer.scope, 'user_supplied_case');
  assert.equal(answer.reference.receipts.tariff.role, 'reference_only');
  assert.equal(answer.followUp.model, 'model_2');
  assert.equal(answer.followUp.sufficientForBAtMost, '48837');
  assert.equal(answer.followUp.sufficientForAAtLeast, '48838');
  assert.equal(answer.aUsd, '3.90');
  assert.deepEqual(answer.bUsd, { minimum: '3.48', maximum: '5.20' });
  const saved = exportProject(p, 48837n, 'high');
  const opened = openProject(JSON.stringify(saved), reference);
  const manual = validate(draftOf(opened.project), reference);
  assert.equal(manual.errors.size, 0);
  assert.deepEqual(exportProject(manual.project, opened.x, opened.edge), saved);
  assert.equal(opened.project.axis.at(48838n).low.bUsd, '3.9000068');
  assert.throws(() => parse(csv(p, 48837n, p.axis.at(48837n), 'low')), /results file/);
});

test('reordered tab-separated columns, mixed language, quoted commas and escaped labels', () => {
  const reordered = lines.map((s) => s.split(',').reverse().join('\t')).join('\r');
  const { project: r } = parse(
    reordered.replace('cache_read', '缓存读取').replace('A_fresh', 'a普通输入单价'),
  );
  assert.deepEqual(r.axis.report, parse(template).project.axis.report);
  const { project } = parse(
    template.replace('Small', '"mini, ""A"""').replace('1200000', '"1,200,000"'),
  );
  assert.equal(project.labels.model_1, 'mini, "A"');
  assert.deepEqual(project.axis.report, r.axis.report);
});

test('limits, a single input column and strict price precision apply before display', () => {
  const a = parse(replace(3, 12, '48838'));
  const b = parse(replace(3, 13, '48837'));
  assert.equal(a.project.axis.report.result, 'A_CHEAPER');
  assert.equal(b.project.axis.report.result, 'B_CHEAPER');
  const header = 'model,cache_read,output,A_fresh,A_read,A_output,B_fresh,B_read,B_output,';
  const one = '\ntiny,1,0,0,0,0,0.000001,0,0,';
  for (const [basis, v] of [
    ['total_input', 1],
    ['fresh_input', 0],
  ]) {
    const { project } = parse(header + basis + one + v, '0');
    assert.equal(project.axis.report.high.bUsd, '0.000000000001');
  }
});

test('reject ambiguous data at its actual row and column, with no untrusted content in messages', () => {
  for (const [row, col, value, why] of [
    [1, 3, 'private-value', /Unknown/],
    [1, 5, 'model', /repeated/],
    [2, 1, '', /alias/],
    [3, 1, 'small', /distinct/],
    [2, 1, '"bad"extra', /quotes/],
    [3, 2, '17', /either/],
    [3, 3, '', /either/],
    [2, 2, '50', /include/],
    [2, 4, '-1', /whole/],
    [2, 4, '1e6', /whole/],
    [2, 4, '9'.repeat(25), /whole/],
    [2, 9, '0.1234567', /decimal/],
    [3, 7, 'private-value', /decimal/],
    [2, 8, '', /Enter/],
    [2, 13, '1000001', /exceeds/],
    [2, 12, '1000001', /exceeds/],
  ]) {
    assert.throws(
      () => parse(replace(row, col, value)),
      (err) => {
        assert(err instanceof SheetProblem);
        assert.equal(err.line, row);
        if (err.column) assert.equal(err.column, col);
        assert.match(err.message, why);
        assert.doesNotMatch(err.message, /private-value/);
        return true;
      },
    );
  }
  for (const n of ['90%', '2000001', '-1', '', '1e6'])
    assert.throws(
      () => parse(template, n),
      (err) => err instanceof SheetProblem && err.retained,
    );
  assert.throws(() => parse(lines[0] + '\n' + lines[1].slice(0, -1)), /Column count/);
  assert.throws(() => parse(replace(2, 1, '"two\nlines"')), /quotes/);
  assert.throws(() => parse(replace(3, 1, '"unfinished')), /quotes/);
  assert.throws(() => parse(replace(3, 1, 'more,fields')), /Too many/);
  assert.throws(() => parse('中'.repeat(Math.ceil(MAX_FILE / 3))), /MiB/);
  assert.throws(() => parse('\n'.repeat(512 * 1024) + 'x'), /128/);
});

test('128 readable rows at the 24-digit boundary, no precision lost in JSON', () => {
  const rows = Array.from({ length: 128 }, (_, i) =>
    lines[1].replace('Small', 'item' + i).replace('1200000', '9'.repeat(24)),
  );
  const { project } = parse([lines[0], ...rows].join('\n'), '１２８，０００，０００');
  assert.equal(project.input.rows.length, 128);
  assert.equal(project.labels.model_128, 'item127');
  assert.equal(project.input.rows[127].input, '9'.repeat(24));
  assert.equal(project.axis.report.read, '128000000');
  const saved = exportProject(project, project.axis.left);
  assert.deepEqual(
    openProject(JSON.stringify(saved), reference).project.axis.report,
    project.axis.report,
  );
  assert.throws(() => parse([lines[0], ...rows, lines[2]].join('\n')), /128/);
});

test('a command-line host uses the same table and withholds aliases and unrecognized input', () => {
  const run = (count) =>
    spawnSync(
      process.execPath,
      ['tools/check-report.mjs', '--json', '--retained', count, 'examples/quotes.csv'],
      { cwd: root, encoding: 'utf8' },
    );
  const result = run('1800000');
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), hostAnswer(parse(template).project, reference));
  assert.doesNotMatch(result.stdout, /Small|Large/);
  const stopped = run('not-a-count');
  assert.equal(stopped.status, 1);
  assert.equal(stopped.stdout, '');
  assert.match(stopped.stderr, /Retained/);
  assert.doesNotMatch(stopped.stderr, /not-a-count|quotes.csv/);
});
