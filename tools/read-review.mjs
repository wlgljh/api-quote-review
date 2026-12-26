import { closeSync, fstatSync, openSync, readSync, statSync } from 'node:fs';
import { center, MAX_FILE, openProject } from '../src/project.mjs';
import { readSheet, SheetProblem } from '../web/sheet.js';
import { verifyExample } from '../web/proof.js';
import { fixture } from './fixture.mjs';

// The launch arguments select one file. Read that handle only once. Leave a
// byte for detecting growth between the size check and the end of the read.
function readLocal(path) {
  if (!statSync(path).isFile()) throw Error('size');
  const file = openSync(path, 'r');
  try {
    const info = fstatSync(file);
    if (!info.isFile() || info.size > MAX_FILE) throw Error('size');
    const bytes = new Uint8Array(info.size + 1);
    let n = 0;
    while (n < bytes.length) {
      const read = readSync(file, bytes, n, bytes.length - n, null);
      if (!read) break;
      n += read;
    }
    if (n !== info.size) throw Error('size');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, n));
  } finally {
    closeSync(file);
  }
}

export async function readReview(args) {
  const sheet = args[0] === '--retained';
  const path = args.at(-1);
  if (args.length !== (sheet ? 3 : 1) || !path || path.startsWith('--')) throw Error('usage');
  const text = readLocal(path);
  const reference = await verifyExample(fixture());
  const { project, x = center(project.axis) } = sheet
    ? readSheet(text, args[1], reference)
    : openProject(text, reference);
  return { project, x, reference };
}

// Keep errors free of aliases, paths and arbitrary input text.
export function diagnostic(e, usage) {
  if (e instanceof SheetProblem) return e.message;
  const messages = new Map([
    ['usage', usage],
    ['size', 'Expected a local file up to 1 MiB.'],
    ['Duplicate JSON key', 'Duplicate JSON field. Keep one value per field in each object.'],
    ['Saved report differs', 'Saved results disagree with the calculation.'],
    ['Wrong version or pin', 'Report version or pack pin does not match.'],
  ]);
  return (
    messages.get(e.message) ?? 'Review stopped. Check the reference, input file and counts.'
  );
}
