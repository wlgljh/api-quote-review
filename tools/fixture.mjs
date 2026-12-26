import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { json, root, text } from './local.mjs';
import { queries } from '../src/cards.mjs';

export function fixture() {
  const get = (name) => join(root, 'evidence', name);
  return {
    pin: json(get('pin.json')),
    image: readFileSync(get('quotes.v5')).toString('base64'),
    example: json(join(root, 'examples/aggregate.json')),
    receipts: Object.fromEntries(
      Object.keys(queries).map((name) => [name, text(get(name + '.receipt.json'))]),
    ),
    verification: json(get('verification.json')),
    decision: json(get('decision.json')),
  };
}
