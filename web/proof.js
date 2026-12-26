import {
  openKnowledgeImageV5,
  verifyKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';
import { bindReceipt, parseContent, queries } from '../src/cards.mjs';
import { review } from '../src/quote.mjs';
import { matches } from '../src/project.mjs';

function requireThat(condition, step) {
  if (!condition) throw new Error(step);
}

async function sha256(bytes) {
  const raw = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(raw), (n) => n.toString(16).padStart(2, '0')).join('');
}

// An authentic lookup may answer a different question. Fail explicitly at the
// unit boundary, even when a provider sends a plausible integer like "90".
export function rejectRequests(example, terms, requests) {
  requireThat(
    requests.unit === 'requests_with_a_hit' && requests.purpose === 'coverage_only',
    'unit',
  );
  try {
    review({ ...example, retained: '90', unit: requests.unit }, terms);
  } catch (error) {
    if (error instanceof TypeError && error.message.startsWith('Need cached input tokens'))
      return true;
    throw error;
  }
  throw new Error('A request count crossed the pricing boundary');
}

export async function verifyExample(fixture, progress = () => {}) {
  const { pin, receipts, example, decision, verification } = fixture;
  const bytes = Uint8Array.from(atob(fixture.image), (c) => c.charCodeAt(0));
  progress('pack');
  requireThat((await sha256(bytes)) === pin.sha256, 'bytes');
  const checked = verifyKnowledgeImageV5(bytes);
  requireThat(checked.valid && checked.stateRoot === pin.stateRoot, 'root');
  const image = openKnowledgeImageV5(bytes);
  const cards = {},
    bindings = {},
    terms = {};
  for (const [name, query] of Object.entries(queries)) {
    progress(name);
    const raw = receipts[name];
    const bundle = JSON.parse(raw);
    const verified = verifyKnoloReceiptBundleV1(bundle, bytes);
    requireThat(
      verified.ok &&
        verified.integrity === 'record-and-replay' &&
        verified.decision === 'allow' &&
        verified.redactedCaller === true &&
        verified.principal === 'box:reader' &&
        verified.byteSha256 === pin.sha256 &&
        verified.stateRoot === pin.stateRoot,
      'replay',
    );
    const cite = {
      version: 'knolo-verified-answer-v1',
      bundleSha256: 'sha256-' + (await sha256(new TextEncoder().encode(raw))),
      pack: { byteSha256: pin.sha256, stateRoot: pin.stateRoot },
    };
    requireThat(matches({ verify: verified, cite }, verification[name]), 'CLI output');
    const { objectId } = bindReceipt(name, bundle, pin);
    const obj = image.getObject(objectId);
    requireThat(obj?.id === objectId, 'object');
    const { rule, body } = parseContent(
      name,
      new TextDecoder('utf-8', { fatal: true }).decode(obj.bytes),
    );
    bindings[name] = { query, objectId, resultRoot: bundle.receipt.queryResult.resultRoot };
    cards[name] = { body, rule, raw, verified, cite, ...bindings[name] };
    if (name !== 'requests') terms[name] = rule;
  }
  progress('decision');
  const report = review(example, terms);
  requireThat(matches({ pin, bindings, report }, decision), 'decision');
  rejectRequests(example, terms, cards.requests.rule);
  return { bytes, pin, cards, bindings, terms, example, report };
}
