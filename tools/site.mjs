import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, json, text } from './local.mjs';
import { parseRule } from '../src/cards.mjs';
import { review } from '../src/quote.mjs';

const get = (file) => text(join(root, file)).trimEnd();
const data = json(join(root, 'examples/aggregate.json'));
const cards = Object.fromEntries(
  ['meter', 'tariff', 'allocation'].map((name) => [
    name,
    parseRule(name, get('cards/' + name + '.md')),
  ]),
);
const result = review(data, cards);
assert.deepEqual(result, json(join(root, 'evidence/decision.json')).report);
assert.deepEqual(
  [
    result.aUsd,
    result.low.bUsd,
    result.high.bUsd,
    result.lost,
    result.next.lastBCheaper.lost,
    result.next.firstACheaper.lost,
  ],
  ['3.90', '3.48', '5.20', '200000', '48837', '48838'],
);
const str = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const script = [
  "'use strict';",
  get('src/quote.mjs').replaceAll('export function ', 'function '),
  'const example = ' + str(data) + ';',
  'const terms = ' + str(cards) + ';',
  get('web/page.js'),
].join('\n');
assert(!/<\/script/i.test(script));
const hash = createHash('sha256').update(script).digest('base64');
const html =
  get('web/page.html')
    .replace('/* SCRIPT */', () => script)
    .replace('/* STYLE */', () => get('web/style.css'))
    .replace('__HASH__', hash) + '\n';
const docs = join(root, 'docs');
const page = join(docs, 'index.html');
if (process.argv[2] === '--check') {
  assert.equal(text(page), html);
} else {
  mkdirSync(docs, { recursive: true });
  writeFileSync(page, html);
}
console.log('Offline example · ' + Buffer.byteLength(html) + ' bytes');
