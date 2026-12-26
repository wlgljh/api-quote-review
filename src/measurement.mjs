import { readRules, usd } from './quote.mjs';
import { max, min, pico } from './sweep.mjs';

// A reading fixes the count on one row, not the other rows. Minimize the
// widest bill interval that can still be left over, with no assumed prior
// over possible readings. See METHOD.md for the integer midpoint argument.
export function measurementChoices({ input, terms, axis }) {
  if (axis.report.result !== 'NEED_SPLIT') return null;

  const { offers } = readRules(terms);
  const width = pico(axis.report.high.bUsd) - pico(axis.report.low.bUsd);
  let capacity = 0n;
  let spare = BigInt(axis.report.lost);
  const rows = [];
  for (const [i, r] of input.rows.entries()) {
    const lo = BigInt(r.lostAtLeast ?? 0);
    const cap = BigInt(r.lostAtMost ?? r.read) - lo;
    spare -= lo;
    if (!cap) continue;
    capacity += cap;
    const b = offers.get(r.model).B;
    rows.push({ row: i + 1, model: r.model, slope: b.fresh - b.read, lo, cap });
  }
  if (rows.length < 2) throw Error('Unexpected fixed comparison');
  const cheap = [...rows].sort((a, b) => (a.slope < b.slope ? -1 : a.slope > b.slope ? 1 : 0));
  const dear = [...cheap].reverse();
  function fill(order, skip, left) {
    let cost = 0n;
    for (const row of order) {
      if (row === skip) continue;
      const n = min(row.cap, left);
      cost += row.slope * n;
      left -= n;
      if (!left) break;
    }
    if (left) throw Error('Inconsistent measurement capacity');
    return cost;
  }

  const choices = rows.map((r) => {
    const otherCapacity = capacity - r.cap;
    const otherMin = max(0n, spare - r.cap);
    const otherMax = min(spare, otherCapacity);
    const middle = min(otherMax, max(otherMin, otherCapacity / 2n));
    const remaining = fill(dear, r, middle) - fill(cheap, r, middle);
    if (remaining < 0n || remaining > width) throw Error('Inconsistent measurement width');
    return {
      row: r.row,
      model: r.model,
      left: r.lo + spare - otherMax,
      right: r.lo + spare - otherMin,
      remaining,
    };
  });
  // Break ties in favor of the chart axis and then original file order.
  const best = choices.reduce((a, b) =>
    b.remaining < a.remaining || (b.remaining === a.remaining && b.model === axis.model)
      ? b
      : a,
  );
  return { width, choices, best };
}

// With two free rows either exact reading fixes both. Keep the chart's
// thresholds as the main question, but allow either row in the entry form.
export function measurementPlan(project) {
  if (project.input.rows.length < 3) return null;
  const plan = measurementChoices(project);
  return plan && plan.choices.length > 2 ? plan : null;
}

// Use row numbers only, including when a host opens a saved JSON report.
export function measurementAdvice(plan) {
  if (!plan) return null;
  const { width, best } = plan;
  return {
    row: best.row,
    measure: 'exact_lost_cached_input_tokens',
    minimum: String(best.left),
    maximum: String(best.right),
    objective: 'minimize_worst_case_b_bill_width',
    currentWidthUsd: usd(width),
    worstRemainingWidthUsd: usd(best.remaining),
  };
}
