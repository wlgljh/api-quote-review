import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { workspace, root, text, withStdio } from '../tools/local.mjs';
import { readReview } from '../tools/read-review.mjs';
import { scenarioReader } from '../src/scenario.mjs';
import { projectOf, exportProject, MAX_FILE } from '../src/project.mjs';
import { readSheet } from '../web/sheet.js';

const server = join(root, 'tools/quote-mcp.mjs');
const source = join(root, 'examples/aggregate.json');
const sample = await readReview([source]);
const sheet = text(join(root, 'examples/quotes.csv'));
const condition = (row, n, relation = 'exactly') => ({
  row,
  relation,
  lostCachedInputTokens: String(n),
});
const launch = (opts, args, run) =>
  withStdio(opts, [server, ...args], async (ask) => {
    const { tools } = await ask('tools/list', {});
    assert.equal(tools.length, 1);
    const [tool] = tools;
    assert.equal(tool.name, 'review_api_quote');
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(tool.annotations.idempotentHint, true);
    assert.deepEqual(Object.keys(tool.inputSchema.properties), ['ifLost', 'ifRetained']);
    const call = (args = {}) => ask('tools/call', { name: tool.name, arguments: args });
    const read = async (ifLost) => {
      const reply = await call(ifLost ? { ifLost } : {});
      assert.ok(!reply.isError);
      assert.deepEqual(reply.structuredContent, JSON.parse(reply.content[0].text));
      return reply.structuredContent;
    };
    return run(read, call);
  });

test('MCP over stdio preserves the original answer on both sides of a one-token boundary', () =>
  workspace(({ opts }) =>
    launch(opts, [source], async (read) => {
      const first = await read();
      assert.deepEqual(first, scenarioReader(sample)());
      assert.equal(first.version, 'api-quote-review/scenario-v1');
      assert.equal(first.scope, 'fictional_reference');
      assert.equal(first.rows, 2);
      assert.equal(first.asLoaded.decision, 'NEED_SPLIT');
      assert.equal(first.asLoaded.followUp.row, 2);
      assert.equal(first.asLoaded.followUp.measure, 'lost_cached_input_tokens');
      assert.equal(first.whatIf, null);
      assert.equal(first.reference.receipts.requests.role, 'excluded_request_unit');
      assert.equal(first.reference.receipts.tariff.role, 'matching_reference_prices');
      for (const [n, answer, cost] of [
        [48837, 'B_CHEAPER', '3.8999982'],
        [48838, 'A_CHEAPER', '3.9000068'],
      ]) {
        const given = [condition(2, n)];
        const r = await read(given);
        assert.deepEqual(r.asLoaded, first.asLoaded);
        assert.deepEqual(r.whatIf.conditions, given);
        assert.equal(r.whatIf.decision, answer);
        assert.deepEqual(r.whatIf.bUsd, { minimum: cost, maximum: cost });
        assert.equal(r.whatIf.followUp, null);
        assert.deepEqual(await read(), first);
      }
    }),
  ));

test('MCP ignores a simulated slider, omits custom IDs and labels, and reads once per process', () =>
  workspace(async ({ cwd, opts }) => {
    const path = join(cwd, '私有 文件 hidden-file.json');
    const rows = sample.project.input.rows.map((r, i) => ({ ...r, model: 'internal_' + i }));
    const prices = Object.fromEntries(
      rows.map((r, i) => [
        r.model,
        sample.project.terms.tariff.models[sample.project.input.rows[i].model],
      ]),
    );
    const p = projectOf(
      { ...sample.project.input, rows },
      prices,
      { internal_1: 'private display name' },
      sample.reference,
    );
    writeFileSync(path, JSON.stringify(exportProject(p, 48838n)));
    await launch(opts, [path], async (read) => {
      const first = await read();
      assert.equal(first.scope, 'user_supplied_case');
      assert.equal(first.reference.receipts.tariff.role, 'reference_only');
      assert.equal(first.asLoaded.decision, 'NEED_SPLIT');
      assert.equal(first.asLoaded.followUp.row, 2);
      assert.equal(first.whatIf, null);
      assert.equal(first.vendorPricesAttested, false);
      assert.equal(first.usageAttested, false);
      assert.doesNotMatch(
        JSON.stringify(first),
        /internal_|private display|hidden-file|[私有]|simulation|slope/,
      );
      writeFileSync(path, text(join(root, 'examples/floor.json')));
      assert.deepEqual(await read(), first);
      assert.equal((await read([condition(2, 48837, 'at_most')])).whatIf.decision, 'B_CHEAPER');
    });
    await launch(opts, [path], async (read) => {
      assert.equal((await read()).asLoaded.decision, 'A_CHEAPER');
    });
    assert.deepEqual(readFileSync(path), readFileSync(join(root, 'examples/floor.json')));
  }));

test('CSV rows remain anonymous. Invalid units, extra arguments and impossible scenarios return no answer', () =>
  workspace(async ({ cwd, opts }) => {
    const path = join(cwd, 'hidden-file.csv');
    const csv = sheet.replace('Large,', 'secret-alias,');
    writeFileSync(path, csv);
    await launch(opts, ['--retained', '1800000', path], async (read, call) => {
      const first = await read();
      assert.equal(first.asLoaded.followUp.row, 2);
      assert.equal(first.reference.receipts.tariff.role, 'reference_only');
      assert.doesNotMatch(JSON.stringify(first), /hidden-file|secret-alias/);
      const c = condition(2, 48838);
      for (const args of [
        { file: path },
        { ifLost: [] },
        { ifLost: [{ ...c, unit: 'requests' }] },
        { ifLost: [{ ...c, lostCachedInputTokens: 48838 }] },
        { ifLost: [{ ...c, relation: 'more' }] },
        { ifLost: [{ ...c, row: 1.5 }] },
        ...['00', '1.0', '1e5', '99%', '-1', '9'.repeat(25)].map((n) => ({
          ifLost: [condition(2, n)],
        })),
        { ifLost: [condition(0, 0)] },
        { ifLost: [condition(3, 0)] },
        { ifLost: [condition(1, 200001)] },
        { ifLost: [condition(1, 1000001, 'at_most')] },
        { ifLost: [c, condition(2, 48837, 'at_most')] },
        { ifLost: [c, condition(1, 100000)] },
        { ifLost: Array(257).fill(c) },
      ]) {
        const r = await call(args);
        assert.equal(r.isError, true);
        assert.equal(r.structuredContent, undefined);
        assert.doesNotMatch(JSON.stringify(r), /hidden-file|secret-alias|A_CHEAPER|B_CHEAPER/);
      }
      for (const [ifLost, message] of [
        [[condition(3, 0)], /Unknown row/],
        [[condition(1, 1000001)], /exceeds/],
        [[c, condition(2, 48837, 'at_most')], /conflict/],
        [[condition(1, 100000), c], /total loss/],
      ]) {
        const reply = await call({ ifLost });
        assert.match(reply.content[0].text, message);
      }
      assert.deepEqual(await read(), first);
      assert.equal(
        (await read([condition(2, 48838, 'at_least')])).whatIf.decision,
        'A_CHEAPER',
      );
    });
    assert.equal(text(path), csv);
  }));

test('config preview emits a working argument array across directories, with no host edits', () =>
  workspace(async ({ cwd, opts }) => {
    const name = '报价 表 & rates.csv';
    const file = join(cwd, name);
    writeFileSync(file, sheet);
    const p = spawnSync(process.execPath, [server, '--config', '--retained', '1800000', name], {
      ...opts,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(p.status, 0);
    assert.equal(p.stderr, '');
    const launchInfo = JSON.parse(p.stdout).mcpServers['api-quote-review'];
    assert.equal(launchInfo.command, process.execPath);
    assert.deepEqual(launchInfo.args, [server, '--retained', '1800000', file]);
    await withStdio({ ...opts, cwd: root }, launchInfo.args, async (ask) => {
      const response = await ask('tools/call', { name: 'review_api_quote', arguments: {} });
      assert.equal(response.structuredContent.asLoaded.decision, 'NEED_SPLIT');
      assert.doesNotMatch(JSON.stringify(response), /报价 表/);
    });
    assert.equal(text(file), sheet);
  }));

test('bad saved results, unreadable bytes, wrong pins and oversized inputs fail before serving', () =>
  workspace(({ cwd, opts }) => {
    const file = join(cwd, 'hidden-file.json');
    const good = exportProject(sample.project, 1n);
    for (const invalid of [
      JSON.stringify({ ...good, report: { ...good.report, aUsd: '0' } }),
      JSON.stringify({ ...good, pin: { ...good.pin, sha256: 'hidden-value' } }),
      Buffer.from([0xff, 0xfe, 0xff]),
      Buffer.alloc(MAX_FILE + 1),
      '{"hidden-value":',
    ]) {
      writeFileSync(file, invalid);
      const p = spawnSync(process.execPath, [server, file], {
        ...opts,
        encoding: 'utf8',
        timeout: 10000,
      });
      assert.equal(p.status, 1);
      assert.equal(p.stdout, '');
      assert.ok(p.stderr.trim().length);
      assert.doesNotMatch(p.stderr, /hidden-file|hidden-value|\.mjs/);
    }
  }));

test('three rows with overlapping bounds reproduce every feasible pair of assumptions', () => {
  const table = [
    sheet.split('\n')[0],
    'Red,,0,4,0,1,1,0,0,1,0,1,3',
    'Green,,0,4,0,1,1,0,1,1,0,,',
    'Blue,,0,4,0,1,1,0,2,1,0,,2',
  ].join('\n');
  const { project } = readSheet(table, '8', sample.reference);
  const read = scenarioReader({ project, reference: sample.reference });
  const base = read();
  assert.equal(base.asLoaded.followUp.row, 3);
  assert.equal(base.asLoaded.decision, 'NEED_SPLIT');
  assert.equal(read([condition(3, 1)]).whatIf.decision, 'NEED_SPLIT');
  assert.equal(read([condition(3, 1)]).whatIf.followUp.row, 2);
  assert.equal(read([condition(3, 1), condition(2, 2)]).whatIf.decision, 'TIE');
  const options = Array.from({ length: 3 }, (_, i) =>
    ['exactly', 'at_least', 'at_most'].flatMap((rel) =>
      [0, 1, 2, 3, 4].map((n) => condition(i + 1, n, rel)),
    ),
  ).flat();
  const possible = [];
  for (let r = 1; r <= 3; r++)
    for (let b = 0; b <= 2; b++)
      if (r + b <= 4) possible.push({ loss: [r, 4 - r - b, b], bill: 12 + b - r });
  const money = (n) => (n === 0 ? '0.00' : (n / 1e6).toFixed(6).replace(/0+$/, ''));
  for (const first of options)
    for (const second of options) {
      const conditions = [first, second];
      const attainable = possible
        .filter(({ loss }) =>
          conditions.every((c) => {
            const n = Number(c.lostCachedInputTokens),
              x = loss[c.row - 1];
            return c.relation === 'exactly'
              ? x === n
              : c.relation === 'at_most'
                ? x <= n
                : x >= n;
          }),
        )
        .map((x) => x.bill);
      if (!attainable.length) {
        assert.throws(() => read(conditions));
        continue;
      }
      const answer = read(conditions);
      assert.deepEqual(answer.asLoaded, base.asLoaded);
      assert.deepEqual(answer.whatIf.bUsd, {
        minimum: money(Math.min(...attainable)),
        maximum: money(Math.max(...attainable)),
      });
    }
  assert.deepEqual(read(), base);
});

test('row 128 accepts a full 24-digit coordinate as a string with no rounding', () => {
  const n = '9'.repeat(24);
  const costs = [sheet.split('\n')[0]];
  for (let i = 1; i <= 128; i++)
    costs.push(['Row ' + i, '', 0, i === 128 ? n : 0, 0, 0, 0, 0, 1, 0, 0, '', ''].join(','));
  const { project } = readSheet(costs.join('\n'), '0', sample.reference);
  const read = scenarioReader({ project, reference: sample.reference });
  const value = read([condition(128, n)]);
  assert.equal(value.whatIf.bUsd.minimum, '999999999999999999.999999');
  assert.equal(value.rows, 128);
  assert.throws(() => read([condition(128, '9'.repeat(23))]));
});

test('MCP distinguishes the suggested measurement from sufficient chart thresholds', () =>
  workspace(({ opts }) =>
    launch(
      opts,
      ['--retained', '2000000', join(root, 'examples/three-models.csv')],
      async (read) => {
        const first = await read();
        assert.equal(first.asLoaded.followUp.row, 3);
        assert.equal(first.asLoaded.bestMeasurement.row, 1);
        assert.equal(first.asLoaded.bestMeasurement.worstRemainingWidthUsd, '0.00');
        assert.doesNotMatch(JSON.stringify(first.asLoaded), /Basic|Fast|Long|model_[123]/);
        const right = await read([condition(1, 600000)]);
        assert.equal(right.whatIf.decision, 'B_CHEAPER');
        assert.equal(right.whatIf.bestMeasurement, undefined);
        const other = await read([condition(3, 600000)]);
        assert.equal(other.whatIf.decision, 'A_CHEAPER');
        assert.deepEqual(await read(), first);
      },
    ),
  ));

test('retained and lost conditions share a single cap, intersect once, and return canonical losses', () =>
  workspace(({ opts }) =>
    launch(opts, [source], async (read, call) => {
      const keep = (n, relation = 'exactly', row = 2) => ({
        row,
        relation,
        retainedCachedInputTokens: String(n),
      });
      const first = await read();
      const check = async (args, expected) => {
        const r = await call(args);
        assert.ok(!r.isError);
        assert.deepEqual(r.structuredContent, JSON.parse(r.content[0].text));
        assert.deepEqual(r.structuredContent, await read(expected));
        assert.deepEqual(r.structuredContent.whatIf.conditions, expected);
      };
      for (const [kept, k, n, next] of [
        [951163, 'at_least', 48837, 'at_most'],
        [951162, 'at_most', 48838, 'at_least'],
        [951162, 'exactly', 48838, 'exactly'],
        [1000000, 'at_least', 0, 'at_most'],
        [800000, 'exactly', 200000, 'exactly'],
      ])
        await check({ ifRetained: [keep(kept, k)] }, [condition(2, n, next)]);
      const c = condition(2, 48837, 'at_most');
      await check({ ifLost: [c], ifRetained: [keep(848837, 'exactly', 1)] }, [
        c,
        condition(1, 151163),
      ]);
      await check(
        { ifLost: Array(128).fill(c), ifRetained: Array(128).fill(keep(951163, 'at_least')) },
        Array(256).fill(c),
      );
      for (const invalid of [
        { ifRetained: [] },
        { ifRetained: [c] },
        { ifLost: [keep(951163)] },
        { ifRetained: [keep(951163, 'exactly', 3)] },
        { ifRetained: [keep(1000001, 'at_least')] },
        { ifRetained: [keep(799999)] },
        { ifRetained: [keep('0.1')] },
        { ifRetained: [keep('95.1163%')] },
        { ifRetained: [{ ...keep(951163), unit: 'requests' }] },
        { ifRetained: [{ ...keep(951163), retainedCachedInputTokens: 951163 }] },
        { ifLost: [c], ifRetained: [keep(951162)] },
        { ifLost: [c], ifRetained: [keep(1000000, 'exactly', 1)] },
        { ifLost: [c], ifRetained: Array(256).fill(keep(951163)) },
      ]) {
        const reply = await call(invalid);
        assert.equal(reply.isError, true);
        assert.equal(reply.structuredContent, undefined);
      }
      assert.deepEqual(await read(), first);
    }),
  ));
