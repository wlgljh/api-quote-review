// One focused search and one full object read per card.
export const queries = {
  meter: 'input counter basis',
  tariff: 'transfer tariff schedule',
  allocation: 'lost hit allocation',
  requests: 'request percentage for operations',
};

export function parseRule(name, body) {
  const blocks = [...body.matchAll(/^```json\n([\s\S]+?)\n```$/gm)];
  if (blocks.length !== 1) throw Error('Expected one rule in ' + name);
  const rule = JSON.parse(blocks[0][1]);
  if (rule?.rule !== name) throw Error('Expected a ' + name + ' rule');
  return rule;
}

export function bindReceipt(name, bundle, pin) {
  if (!Object.hasOwn(queries, name)) throw Error('Unknown card');
  const r = bundle.receipt;
  if (
    bundle.pack.byteSha256 !== pin.sha256 ||
    bundle.pack.stateRoot !== pin.stateRoot ||
    r.stateRoot !== pin.stateRoot ||
    r.imageId !== 'quotes'
  )
    throw Error('Unexpected mount');
  if (r.query !== queries[name]) throw Error('This lookup does not answer ' + name);
  if (r.hitCount !== 1 || r.returned.length !== 1) throw Error('Expected a single result');
  const [{ objectId }] = r.returned;
  return { objectId, imageId: r.imageId, stateRoot: r.stateRoot };
}

export function parseContent(name, content) {
  if (!content.startsWith('source: cards/' + name + '.md\nlocator: ')) throw Error('Wrong source');
  const offset = content.indexOf('\n\n');
  if (offset < 0) throw Error('Missing card text');
  const body = content.slice(offset + 2);
  return { body, rule: parseRule(name, body) };
}
