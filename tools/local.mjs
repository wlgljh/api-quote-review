// One isolated publisher and receiver. Only the four public cards enter the image.
import { spawnSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';
import { uniqueJson } from '../src/unique-json.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
const bin = (pkg, file) => join(root, 'node_modules', '@knolo', pkg, 'bin', file + '.mjs');
export const files = ['allocation', 'meter', 'requests', 'tariff'];
export const text = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
export const json = (path) =>
  uniqueJson(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)));
export const save = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
export const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

export async function workspace(run) {
  const base = realpathSync(tmpdir());
  const cwd = mkdtempSync(join(base, 'api-quote-'));
  const env = { HOME: cwd, USERPROFILE: cwd, TEMP: cwd, TMP: cwd, TMPDIR: cwd };
  for (const name of ['SystemRoot', 'WINDIR', 'LANG']) {
    if (process.env[name]) env[name] = process.env[name];
  }
  const opts = { cwd, env, windowsHide: true };
  function execute(cmd, args) {
    const p = spawnSync(process.execPath, [cmd, ...args], {
      ...opts,
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 1024 * 1024,
    });
    if (p.error) throw p.error;
    if (p.status !== 0)
      throw Error([basename(cmd), ...args.slice(0, 2), p.stderr, p.stdout].join(' '));
    return p.stdout.replaceAll('\r\n', '\n').trim();
  }
  const cli = (...args) => execute(bin('cli', 'knolo'), args);
  const box = (...args) => execute(bin('box', 'knolo-box'), args);
  try {
    return await run({ cwd, opts, cli, box });
  } finally {
    const owned = realpathSync(cwd);
    if (dirname(owned) === base && /^api-quote-[A-Za-z0-9]{6}$/.test(basename(owned))) {
      rmSync(owned, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

export function build({ cwd, box, cli }) {
  const cards = join(cwd, 'cards');
  const buildDir = join(cwd, 'build');
  const published = join(cwd, 'published');
  const config = join(cwd, 'box.json');
  mkdirSync(cards);
  mkdirSync(published);
  for (const name of files) {
    const body = text(join(root, 'cards', name + '.md')).trimEnd() + '\n';
    writeFileSync(join(cards, name + '.md'), body, { flag: 'wx' });
  }
  save(config, {
    agentId: 'quote-review',
    autoRebuild: false,
    output: buildDir,
    grokHome: cwd,
    scopes: {
      files: { roots: [cards] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  });
  box('build', '--config', config);
  box('export', '--config', config, '--out', published, '--license', 'Apache-2.0');
  const { scopes } = json(join(buildDir, 'pins.json'));
  assert.deepEqual(Object.keys(scopes), ['files']);
  const { sha256, stateRoot } = scopes.files;
  const image = join(published, 'files.v5');
  assert.equal(sha(image), sha256);
  cli('verify', image);
  return { image, policy: join(buildDir, 'policy.json'), pin: { sha256, stateRoot } };
}

export function mount({ cli, cwd }, { image, policy, pin }) {
  assert.equal(sha(image), pin.sha256);
  const config = join(cwd, 'reader.json');
  const audit = join(cwd, 'audit');
  mkdirSync(audit);
  cli(
    'mount',
    'add',
    'sha256:' + pin.sha256,
    '--path',
    image,
    '--config',
    config,
    '--id',
    'quotes',
    '--policy',
    policy,
    '--agent',
    'reviewer',
    '--audit-dir',
    audit,
  );
  return { config, audit };
}

// Minimal newline-delimited MCP client. One outstanding request, no network or host setup.
export async function withStdio(opts, args, run) {
  const p = spawn(process.execPath, args, opts);
  const closed = new Promise((resolve, reject) => {
    p.once('error', reject);
    p.once('close', resolve);
  });
  const lines = createInterface({ input: p.stdout, crlfDelay: Infinity });
  const input = lines[Symbol.asyncIterator]();
  let seq = 0,
    err = '';
  p.stderr.setEncoding('utf8').on('data', (chunk) => {
    err = (err + chunk).slice(-1024);
  });
  p.stdin.on('error', (e) => {
    err = e.message;
  });
  const send = (obj) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n');
  async function ask(method, params) {
    const id = ++seq;
    // An independent deadline for each exchange. Receipt verification may be
    // slow on cross-OS filesystems while the server is waiting for the client.
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      p.kill();
    }, 45000);
    try {
      send({ id, method, params });
      for (;;) {
        const { value, done } = await input.next();
        if (expired) throw Error('MCP timeout while waiting for ' + method);
        if (done) throw Error('MCP stopped before ' + method + '. ' + err);
        const message = JSON.parse(value);
        if (message.id === undefined) continue;
        assert.equal(message.id, id);
        if (message.error) throw Error(message.error.message);
        return message.result;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    await ask('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'api-quote-review', version: '1.0.0' },
    });
    send({ method: 'notifications/initialized' });
    return await run(ask);
  } finally {
    p.stdin.end();
    const stop = setTimeout(() => p.kill(), 2000);
    await closed;
    clearTimeout(stop);
    lines.close();
  }
}

export function withReader({ opts }, config, run) {
  return withStdio(opts, [bin('mcp', 'knolo-mcp'), '--config', config], (ask) =>
    run(async (name, args = {}) => {
      const reply = await ask('tools/call', { name, arguments: args });
      if (reply.isError) throw Error(reply.content[0].text);
      return reply.structuredContent ?? JSON.parse(reply.content[0].text);
    }),
  );
}
