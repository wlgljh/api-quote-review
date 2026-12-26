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

// Hold one row fixed at x, and fill the other capacities twice, cheapest
// and dearest first. The envelopes are linear between capacity boundaries.
// Only the default pivot guarantees both bounds are nondecreasing.
function envelope(input, terms, report, requested) {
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

  const index =
    requested === undefined ? rows.length - 1 : rows.findIndex((r) => r.model === requested);
  if (requested !== undefined && index < 0) throw Error('Expected a movable row');
  const pivot = index < 0 ? null : rows.splice(index, 1)[0];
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

  return { model, baseline, left, right, curve, point };
}

// Given an already validated project, inspect an arbitrary unfixed row.
// Never reuse the default chart's binary search on this second curve.
export function rowCurve({ input, terms, axis }, model) {
  if (typeof model !== 'string') throw Error('Expected a model');
  return model === axis.model ? axis : envelope(input, terms, axis.report, model);
}

export function sweep(input, terms) {
  const report = review(input, terms);
  const { model, baseline, left, right, curve, point } = envelope(input, terms, report);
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
