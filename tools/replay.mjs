import { strict as assert } from 'node:assert';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  workspace,
  build,
  mount,
  withReader,
  files,
  root,
  json,
  save,
  sha,
  text,
} from './local.mjs';
import { parseContent, bindReceipt, queries } from '../src/cards.mjs';
import { review } from '../src/quote.mjs';

function loadPack(dir) {
  return {
    image: join(dir, 'quotes.v5'),
    policy: join(dir, 'policy.json'),
    pin: json(join(dir, 'pin.json')),
  };
}

function checkBundle(ctx, pack, file) {
  const run = (command) => JSON.parse(ctx.cli('receipt', command, file, '--pack', pack.image));
  const checked = run('verify');
  assert.equal(checked.ok, true);
  assert.equal(checked.integrity, 'record-and-replay');
  assert.equal(checked.decision, 'allow');
  assert.equal(checked.redactedCaller, true);
  const cite = run('cite');
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.equal(cite.bundleSha256, 'sha256-' + sha(file));
  assert.equal(cite.pack.byteSha256, pack.pin.sha256);
  assert.equal(cite.pack.stateRoot, pack.pin.stateRoot);
  return { verify: checked, cite };
}

async function round(ctx, mode, out, custom) {
  const dir = join(root, 'evidence');
  const create = mode === 'pack';
  const search = create || mode === 'demo' || mode === 'rebuild';
  const saved = create ? null : loadPack(dir);
  const pack = create || mode === 'rebuild' ? build(ctx) : saved;
  if (saved) assert.deepEqual(pack.pin, saved.pin);
  if (mode === 'rebuild') assert.equal(sha(pack.policy), sha(saved.policy));
  if (create) {
    // Refuse to overwrite a previous proof. Release authors choose a new output directory.
    mkdirSync(out);
    copyFileSync(pack.image, join(out, 'quotes.v5'));
    copyFileSync(pack.policy, join(out, 'policy.json'));
    save(join(out, 'pin.json'), pack.pin);
  }
  const { config } = mount(ctx, pack);
  const rules = {},
    proofs = {},
    bindings = {};
  const paths = create ? out : search ? ctx.cwd : dir;
  const trace = (msg) => {
    if (!custom) console.log(msg);
  };
  trace('Pack ' + pack.pin.sha256 + '\nRoot ' + pack.pin.stateRoot);
  await withReader(ctx, config, async (call) => {
    const checked = await call('knolo_verify', { imageId: 'quotes' });
    assert.equal(checked.results.length, 1);
    assert.equal(checked.results[0].valid, true);
    assert.equal(checked.results[0].stateRoot, pack.pin.stateRoot);
    assert.equal(checked.results[0].byteSha256, pack.pin.sha256);
    for (const name of files) {
      const file = join(paths, name + '.receipt.json');
      if (search) {
        const r = await call('knolo_search', {
          query: queries[name],
          imageIds: ['quotes'],
          limit: 2,
        });
        assert.equal(r.hits.length, 1, 'Expected a unique search hit for ' + name);
        const exportResult = JSON.parse(
          ctx.cli(
            'receipt',
            'export',
            r.hits[0].receiptId,
            '--config',
            config,
            '--out',
            file,
            '--redact',
          ),
        );
        assert.ok(exportResult.ok && exportResult.redactedCaller);
        assert.equal(json(file).receipt.returned[0].objectId, r.hits[0].objectId);
      }
      // Verification is necessary but an unrelated, valid coverage lookup
      // must never substitute for the input meter contract.
      proofs[name] = checkBundle(ctx, pack, file);
      const bundle = json(file);
      const ref = bindReceipt(name, bundle, pack.pin);
      if (name === 'requests') {
        assert.throws(() => bindReceipt('meter', bundle, pack.pin), /does not answer meter/);
        trace('  requests → meter substitution refused despite a valid receipt');
      }
      const read = await call('knolo_get', ref);
      for (const field of ['objectId', 'stateRoot', 'imageId'])
        assert.equal(read[field], ref[field]);
      assert.equal(read.start, 0);
      assert.equal(read.end, bundle.receipt.returned[0].end);
      const { rule, body } = parseContent(name, read.content);
      assert.equal(body, text(join(root, 'cards', name + '.md')).trimEnd());
      if (name !== 'requests') rules[name] = rule;
      else assert.equal(rule.unit, 'requests_with_a_hit');
      bindings[name] = {
        query: queries[name],
        objectId: ref.objectId,
        resultRoot: bundle.receipt.queryResult.resultRoot,
      };
      trace('  ' + name + ' · ' + proofs[name].verify.receiptId + ' · verify + cite + read OK');
    }
  });
  if (!search) assert.deepEqual(proofs, json(join(dir, 'verification.json')));
  const input = json(join(root, 'examples', 'aggregate.json'));
  const report = review(input, rules);
  const decision = { pin: pack.pin, bindings, report };
  if (create) {
    save(join(out, 'verification.json'), proofs);
    save(join(out, 'decision.json'), decision);
  } else {
    // Fresh calls change IDs and clocks. Stable query, object and result roots must agree.
    assert.deepEqual(decision, json(join(dir, 'decision.json')));
  }
  if (custom) {
    console.log(
      JSON.stringify({ pin: pack.pin, bindings, report: review(json(custom), rules) }, null, 2),
    );
    return;
  }
  trace(
    'A $' +
      report.aUsd +
      '   B $' +
      report.low.bUsd +
      ' … $' +
      report.high.bUsd +
      '   ' +
      report.result,
  );
  trace(
    'Ask for lost large-model reads. B wins through ' +
      report.next.lastBCheaper.lost +
      ', A wins from ' +
      report.next.firstACheaper.lost +
      '.',
  );
}

const [mode = 'verify', arg, ...rest] = process.argv.slice(2);
if (
  !['verify', 'demo', 'rebuild', 'price', 'pack'].includes(mode) ||
  ['price', 'pack'].includes(mode) !== Boolean(arg) ||
  rest.length
) {
  console.error(
    'Usage: node tools/replay.mjs (verify | demo | rebuild | price <file> | pack <new-directory>)',
  );
  process.exitCode = 2;
} else {
  try {
    await workspace((ctx) =>
      round(ctx, mode, mode === 'pack' && resolve(arg), mode === 'price' && resolve(arg)),
    );
  } catch (e) {
    console.error('Review stopped. ' + e.message);
    process.exitCode = 1;
  }
}
