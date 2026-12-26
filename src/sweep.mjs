import { readRules, review, usd } from './quote.mjs';

export const min = (x, y) => (x < y ? x : y);
export const max = (x, y) => (x > y ? x : y);
export const clamp = (x, lo, hi) => min(hi, max(lo, x));
const compare = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

// Inverse of usd() for the canonical strings returned by the pricing engine.
export function pico(value) {
  const [whole, fraction] = value.split('.');
  return BigInt(whole + fraction.padEnd(12, '0'));
}

export function constrain(input, model, lo, hi) {
  return {
    ...input,
    rows: input.rows.map((row) =>
      row.model === model ? { ...row, lostAtLeast: String(lo), lostAtMost: String(hi) } : row,
    ),
  };
}

// Sweep the movable row with the highest loss cost. For any fixed x the
// remaining losses fill successive capacities on the other rows, in the
// same two orders as in review(). Each filled capacity is a potential bend.
// Equal slopes and negative prices of displacement are both permitted.
export function sweep(input, terms) {
  const report = review(input, terms);
  const { offers } = readRules(terms);
  let spare = BigInt(report.lost);
  let floor = pico(report.fullRetentionBUsd);
  let capacity = 0n;
  const rows = input.rows
    .map((row) => {
      const plan = offers.get(row.model).B;
      const slope = plan.fresh - plan.read;
      const lo = BigInt(row.lostAtLeast ?? 0);
      const cap = BigInt(row.lostAtMost ?? row.read) - lo;
      capacity += cap;
      spare -= lo;
      floor += lo * slope;
      return { model: row.model, slope, cap, lo };
    })
    .filter((r) => r.cap > 0n)
    .sort((a, b) => compare(a.slope, b.slope) || compare(a.model, b.model));

  const pivot = rows.pop();
  const model = pivot?.model ?? input.rows[0].model;
  const baseline = pico(report.aUsd);
  const others = [...rows].reverse();
  const left = pivot
    ? pivot.lo + max(0n, spare - (capacity - pivot.cap))
    : BigInt(input.rows[0].lostAtLeast ?? 0);
  const right = pivot ? pivot.lo + min(spare, pivot.cap) : left;
  const knots = new Set([left, right]);
  if (pivot) {
    for (const order of [rows, others]) {
      let x = pivot.lo + spare;
      for (const r of order) {
        x -= r.cap;
        if (x > left && x < right) knots.add(x);
      }
    }
  }
  function cost(x, order) {
    if (!pivot) return floor;
    let value = floor + (x - pivot.lo) * pivot.slope;
    let todo = spare - (x - pivot.lo);
    for (const r of order) {
      const n = min(todo, r.cap);
      value += n * r.slope;
      todo -= n;
      if (!todo) break;
    }
    return value;
  }
  function point(x) {
    if (typeof x !== 'bigint' || x < left || x > right) throw new RangeError('Outside sweep');
    return { x, low: cost(x, rows), high: cost(x, others) };
  }
  const curve = [...knots].sort(compare).map(point);

  // Both bounds are nondecreasing. Find the first integer meeting a condition,
  // including the case in which it already holds at the left endpoint.
  function first(test) {
    if (!test(curve.at(-1))) return null;
    let lo = left,
      hi = right;
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      if (test(point(mid))) hi = mid;
      else lo = mid + 1n;
    }
    return lo;
  }
  const firstNotB = first((p) => p.high >= baseline);
  const lastB = firstNotB === null ? right : firstNotB > left ? firstNotB - 1n : null;
  const firstA = first((p) => p.low > baseline);
  function at(x) {
    const { low, high } = point(x);
    if (left === right) return report;
    const result = review(constrain(input, model, x, x), terms);
    if (result.low.bUsd !== usd(low) || result.high.bUsd !== usd(high)) {
      throw new Error('Conditional quote disagrees with the curve');
    }
    return result;
  }
  if (curve[0].low !== pico(report.low.bUsd) || curve.at(-1).high !== pico(report.high.bUsd)) {
    throw new Error('Endpoints disagree');
  }
  return { model, report, baseline, left, right, curve, point, at, lastB, firstA };
}
