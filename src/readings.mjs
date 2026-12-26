import { classify } from './quote.mjs';
import { rowCurve } from './sweep.mjs';

// On one row, retained + lost = A's cached input tokens. Subtraction
// reverses a one-sided bound. Twice through this function is the identity.
export function complement(total, kind, n) {
  if (typeof total !== 'bigint' || typeof n !== 'bigint' || n < 0n || n > total)
    throw RangeError('Count outside this row');
  if (!['min', 'max', 'exact'].includes(kind)) throw TypeError('Unknown reading relation');
  return { kind: kind === 'min' ? 'max' : kind === 'max' ? 'min' : 'exact', n: total - n };
}

// Each segment of each envelope is affine. Split at and just after the
// integer floor of every intersection with A. This preserves a one-token
// tie, a horizontal tie segment, and either direction of crossing.
function partition({ baseline, left, right, curve, point }) {
  const starts = new Set(curve.map((p) => p.x));
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1],
      b = curve[i];
    for (const side of ['low', 'high']) {
      const y = a[side],
        z = b[side];
      if (y === z || (y < baseline && z < baseline) || (y > baseline && z > baseline)) continue;
      const at = a.x + ((baseline - y) * (b.x - a.x)) / (z - y);
      starts.add(at);
      if (at < right) starts.add(at + 1n);
    }
  }
  const cuts = [...starts].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  if (cuts[0] !== left || cuts.at(-1) !== right) throw Error('Unexpected range');
  const groups = [];
  for (const [i, lo] of cuts.entries()) {
    const hi = i === cuts.length - 1 ? right : cuts[i + 1] - 1n;
    const { low, high } = point(lo);
    const decision = classify(baseline, low, high);
    if (groups.at(-1)?.decision === decision) groups.at(-1).hi = hi;
    else groups.push({ lo, hi, decision });
  }
  return groups;
}

// Output is in ascending order for either counter. It classifies *exact*
// readings only. An interval or one-sided assumption is priced separately.
export function readingBands(project, model, counter = 'lost') {
  if (!['retained', 'lost'].includes(counter)) throw TypeError('Unknown counter');
  const bands = partition(rowCurve(project, model));
  if (counter === 'lost') return bands;
  const total = BigInt(project.input.rows.find((r) => r.model === model).read);
  return bands
    .reverse()
    .map(({ lo, hi, decision }) => ({ lo: total - hi, hi: total - lo, decision }));
}
