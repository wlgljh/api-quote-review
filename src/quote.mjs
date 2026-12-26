// Exact quote arithmetic. One money unit is 10^-12 USD:
// one token times one microdollar per million tokens.
function check(ok, why) {
  if (!ok) throw new TypeError(why);
}

function object(value, label) {
  check(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Expected ' + label,
  );
}

function fields(value, required, extras = []) {
  object(value, 'object');
  for (const key of required) check(Object.hasOwn(value, key), 'Missing ' + key);
  for (const key of Object.keys(value)) {
    check(required.includes(key) || extras.includes(key), 'Unexpected field ' + key);
  }
}

function tokens(value) {
  check(
    typeof value === 'string' && /^(0|[1-9]\d{0,23})$/.test(value),
    'Use whole token strings',
  );
  return BigInt(value);
}

function rate(value) {
  check(
    typeof value === 'string' && /^(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(value),
    'Invalid rate',
  );
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(6, '0'));
}

export function usd(amount) {
  const digits = (amount < 0n ? -amount : amount).toString().padStart(13, '0');
  const cents = digits.slice(-12).replace(/0+$/, '').padEnd(2, '0');
  return (amount < 0n ? '-' : '') + digits.slice(0, -12) + '.' + cents;
}

// Only accept this declarative contract. Retrieved text is data, never executable code.
export function readRules(cards) {
  fields(cards, ['meter', 'allocation', 'tariff']);
  const { meter, allocation, tariff } = cards;
  fields(meter, ['rule', 'basis', 'unit', 'charges']);
  check(
    meter.rule === 'meter' &&
      meter.unit === 'cached_input_tokens' &&
      JSON.stringify(meter.basis) === '["inclusive","fresh"]' &&
      JSON.stringify(meter.charges) === '["fresh","read","output"]',
    'Unknown metering convention',
  );
  fields(allocation, ['rule', 'mode', 'newHits', 'compare']);
  check(
    allocation.rule === 'allocation' &&
      allocation.mode === 'bounded_loss' &&
      allocation.newHits === false &&
      allocation.compare === 'strict_before_rounding',
    'Unknown loss rule',
  );
  fields(tariff, ['rule', 'currency', 'per', 'models']);
  check(
    tariff.rule === 'tariff' && tariff.currency === 'USD' && tariff.per === '1000000',
    'Expected USD per million',
  );
  object(tariff.models, 'model rates');
  const offers = new Map();
  for (const [name, plans] of Object.entries(tariff.models)) {
    check(/^[a-z][a-z0-9_-]{0,31}$/.test(name), 'Invalid model label');
    fields(plans, ['A', 'B']);
    function rates(card) {
      fields(card, meter.charges);
      return Object.fromEntries(meter.charges.map((key) => [key, rate(card[key])]));
    }
    offers.set(name, { A: rates(plans.A), B: rates(plans.B) });
  }
  check(offers.size > 0 && offers.size <= 128, 'Expected 1 to 128 models');
  return { meter, offers };
}

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0n);
const min = (a, b) => (a < b ? a : b);
const max = (a, b) => (a > b ? a : b);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function normalize(row, rules) {
  fields(row, ['model', 'basis', 'input', 'read', 'output'], ['lostAtLeast', 'lostAtMost']);
  const { model, basis } = row;
  check(rules.offers.has(model), 'Unknown model');
  check(rules.meter.basis.includes(basis), 'Specify the input basis');
  const read = tokens(row.read),
    output = tokens(row.output);
  const fresh = tokens(row.input) - (basis === 'inclusive' ? read : 0n);
  check(fresh >= 0n, 'Reads exceed inclusive input');
  const lo = Object.hasOwn(row, 'lostAtLeast') ? tokens(row.lostAtLeast) : 0n;
  const hi = Object.hasOwn(row, 'lostAtMost') ? tokens(row.lostAtMost) : read;
  check(lo <= hi && hi <= read, 'Impossible row bounds');
  const { A, B } = rules.offers.get(model);
  const price = (p) => fresh * p.fresh + read * p.read + output * p.output;
  return {
    model,
    fresh,
    read,
    output,
    lo,
    hi,
    a: price(A),
    b: price(B),
    extra: B.fresh - B.read,
  };
}

// After satisfying every floor, move loss to the cheapest (or dearest) row
// with spare capacity. Witnesses include a subtotal for every model.
function extreme(rows, loss, a) {
  let remaining = loss - sum(rows, 'lo');
  let b = 0n;
  const allocation = rows
    .map((row) => {
      const take = min(row.hi - row.lo, remaining);
      remaining -= take;
      const moved = row.lo + take;
      const subtotal = row.b + moved * row.extra;
      b += subtotal;
      return {
        model: row.model,
        lost: String(moved),
        retained: String(row.read - moved),
        freshB: String(row.fresh + moved),
        output: String(row.output),
        aUsd: usd(row.a),
        bUsd: usd(subtotal),
      };
    })
    .sort((x, y) => compare(x.model, y.model));
  check(remaining === 0n, 'Unallocated loss');
  return { b, witness: { bUsd: usd(b), bMinusAUsd: usd(b - a), allocation } };
}

// With two models the expensive-loss count x determines the complete split.
// B(x) = b0 + cheap.extra * loss + (dear.extra - cheap.extra) * x.
function breakpoint(rows, loss, a, b0) {
  if (rows.length !== 2) return null;
  const [cheap, dear] = rows;
  const slope = dear.extra - cheap.extra;
  if (!slope) return null;
  const lo = max(dear.lo, loss - cheap.hi);
  const hi = min(dear.hi, loss - cheap.lo);
  const start = b0 + cheap.extra * loss;
  const point = (x) =>
    x < lo || x > hi ? null : { lost: String(x), bUsd: usd(start + slope * x) };
  const target = a - start;
  // Reaching here requires the interval to touch or cross A.
  check(target >= 0n, 'Expected a crossing');
  return {
    model: dear.model,
    fromLost: String(lo),
    throughLost: String(hi),
    lastBCheaper: target > 0n ? point((target - 1n) / slope) : null,
    equal: target % slope === 0n ? point(target / slope) : null,
    firstACheaper: point(target / slope + 1n),
  };
}

// Use the same strict comparison for an entire case and for any exact row reading.
export function classify(a, low, high) {
  if (high < a) return 'B_CHEAPER';
  if (low > a) return 'A_CHEAPER';
  return low === a && high === a ? 'TIE' : 'NEED_SPLIT';
}

export function review(input, cards) {
  const rules = readRules(cards);
  fields(input, ['unit', 'retained', 'rows']);
  check(
    input.unit === rules.meter.unit,
    'Need cached input tokens, not requests or a percentage',
  );
  check(
    Array.isArray(input.rows) && input.rows.length > 0 && input.rows.length <= 128,
    'Expected 1 to 128 rows',
  );
  const rows = input.rows
    .map((row) => normalize(row, rules))
    .sort((x, y) => compare(x.extra, y.extra) || compare(x.model, y.model));
  check(new Set(rows.map((r) => r.model)).size === rows.length, 'Duplicate model');
  const read = sum(rows, 'read'),
    kept = tokens(input.retained),
    loss = read - kept;
  check(sum(rows, 'lo') <= loss && loss <= sum(rows, 'hi'), 'Infeasible retained count');
  const a = sum(rows, 'a'),
    b0 = sum(rows, 'b');
  const low = extreme(rows, loss, a);
  const high = extreme([...rows].reverse(), loss, a);
  const result = classify(a, low.b, high.b);
  return {
    result,
    unit: input.unit,
    read: String(read),
    retained: String(kept),
    lost: String(loss),
    aUsd: usd(a),
    fullRetentionBUsd: usd(b0),
    low: low.witness,
    high: high.witness,
    next: result === 'NEED_SPLIT' ? breakpoint(rows, loss, a, b0) : null,
  };
}
