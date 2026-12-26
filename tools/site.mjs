import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild-wasm';
import { root, json, text } from './local.mjs';
import { fixture } from './fixture.mjs';
import { preview } from './preview.mjs';
import { verifyExample } from '../web/proof.js';

const get = (file) => text(join(root, file)).trimEnd();
const data = fixture();
const result = (await verifyExample(data)).report;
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
const pkg = json(join(root, 'node_modules/@knolo/core/package.json'));
assert.equal(pkg.license, 'Apache-2.0');
assert.equal(pkg.version, '6.2.4');
const artifact = await build({
  stdin: {
    contents: "import {start} from './web/page.js';start(" + JSON.stringify(data) + ');',
    resolveDir: root,
    sourcefile: 'embed.js',
  },
  absWorkingDir: root,
  write: false,
  bundle: true,
  minify: true,
  treeShaking: true,
  charset: 'utf8',
  legalComments: 'inline',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  metafile: true,
  logLevel: 'warning',
});
for (const path of Object.keys(artifact.metafile.inputs)) {
  if (path.includes('node_modules')) assert.match(path, /^node_modules\/@knolo\/core\//);
}
const script = artifact.outputFiles[0].text.trimEnd();
assert(!/<\/script/i.test(script));
const hash = createHash('sha256').update(script).digest('base64');
const notice = get('NOTICE') + '\n\n' + get('LICENSE');
assert(!notice.includes('-->'));
const html =
  get('web/page.html')
    .replace('/* SCRIPT */', () => script)
    .replace('/* STYLE */', () =>
      ['style', 'forms', 'layout', 'print'].map((name) => get('web/' + name + '.css')).join('\n'),
    )
    .replace('__HASH__', hash)
    .replace('</html>', () => '<!--\n' + notice + '\n-->\n</html>') + '\n';
const docs = join(root, 'docs');
for (const [file, content] of [
  ['index.html', html],
  ['range.svg', preview(result, false)],
  ['range.zh.svg', preview(result, true)],
]) {
  const path = join(docs, file);
  if (process.argv[2] === '--check') {
    assert(text(path) === content, 'Stale ' + file + '. Run npm run site.');
  } else {
    mkdirSync(docs, { recursive: true });
    writeFileSync(path, content);
  }
}
console.log('Offline quote review · ' + Buffer.byteLength(html) + ' bytes');
