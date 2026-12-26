import { h, t, count, money, ratio, abs, interval, displayId } from './ui.js';
import { pico, min, max, clamp } from '../src/sweep.mjs';
import { usd } from '../src/quote.mjs';

// Only the drawing uses floating point coordinates. All choices, including
// the keyboard's one-token step, are integers no matter how wide the domain.
const MAX_STEPS = 1000000n;
export function track(axis, x) {
  const distance = axis.right - axis.left;
  const steps = min(MAX_STEPS, distance);
  return {
    steps: String(steps),
    value: steps ? String(((x - axis.left) * steps + distance / 2n) / distance) : '0',
    read: (value) =>
      steps
        ? axis.left + (clamp(BigInt(value), 0n, steps) * distance + steps / 2n) / steps
        : axis.left,
  };
}

function compact(n, unit) {
  let raw = unit ? usd(abs(n)).replace(/\.00$/, '') : String(abs(n));
  if (raw.length > 10) raw = Number(raw).toExponential(2).replace('e+', 'e');
  return (n < 0n ? '−' : '') + (unit ? '$' : '') + raw;
}
function shortTick(x) {
  for (const [div, label] of [
    [1000000000n, 'B'],
    [1000000n, 'M'],
    [1000n, 'k'],
  ]) {
    if (x && x % div === 0n && x / div < 1000n) return String(x / div) + label;
  }
  return String(x).length <= 6 ? count(x) : compact(x, false);
}

export function geometry(axis, size) {
  const width = Math.max(200, Math.round(size));
  const height = width < 420 ? 198 : 218;
  const lo = min(axis.curve[0].low, axis.baseline);
  const hi = max(axis.curve.at(-1).high, axis.baseline);
  const labels = [lo, axis.baseline, hi].map((n) => compact(n, true));
  const long = Math.max(...labels.map((v) => v.length));
  const left = Math.min(Math.round(width * 0.38), Math.max(51, 13 + long * 7));
  const right = width - 13;
  const bottom = height - 32,
    top = showsSwitch(axis) ? 35 : 18;
  const X = (x) => left + ratio(x - axis.left, axis.right - axis.left) * (right - left);
  const Y = (v) =>
    hi === lo ? (bottom + top) / 2 : bottom - ratio(v - lo, hi - lo) * (bottom - top);
  return { width, height, lo, hi, left, right, bottom, top, X, Y };
}

function showsSwitch(axis) {
  return (
    axis.lastB !== null &&
    axis.firstA !== null &&
    axis.lastB + 1n === axis.firstA &&
    String(axis.firstA).length <= 9
  );
}

function switchLine(axis, X, base, left, right) {
  if (!showsSwitch(axis)) return '';
  const cx = X(axis.firstA);
  const label = t('A wins from ' + count(axis.firstA), count(axis.firstA) + ' 起选 A');
  const size = label.length * 6.8 + 22;
  const w = Math.min(size, right - left);
  const start = Math.min(Math.max(left, cx - w / 2), right - w);
  if (w < size - 8) return '';
  return h`<g>
    <path d="M${cx} 23 V${base}" fill="none" stroke="#b7632d" stroke-width="1.15" stroke-dasharray="2 4"/>
    <rect x="${start}" y="1" width="${w}" height="23" rx="6" fill="#fff0de"/>
    <text x="${start + w / 2}" y="17" text-anchor="middle" font-size="12" font-weight="600" fill="#874118">${label}</text>
    <path d="M${cx} ${base - 5}l5 5-5 5-5-5Z" fill="white" stroke="#b25721" stroke-width="2"/>
  </g>`;
}

export function chart(project, x, size) {
  const a = project.axis;
  const { width, height, lo, hi, left, right, bottom, top, X, Y } = geometry(a, size);
  const p = a.point(x),
    cx = X(x),
    base = Y(a.baseline);
  const bound = a.curve.some((v) => v.low !== v.high);
  const low = a.curve.map((v) => [X(v.x), Y(v.low)].join(',')).join(' ');
  const high = a.curve.map((v) => [X(v.x), Y(v.high)].join(',')).join(' ');
  const area = bound
    ? high.split(' ').reverse().join(' ')
    : right + ',' + bottom + ' ' + left + ',' + bottom;
  const yLabels = [{ n: a.baseline, y: base, fixed: true }];
  if (lo !== hi) {
    const divisions = 4n;
    for (const k of [0n, 4n, 2n, 1n, 3n]) {
      const value = lo + ((hi - lo) * k) / divisions,
        pos = Y(value);
      if (
        yLabels.some((v) => Math.abs(v.y - pos) < 23 || compact(v.n, true) === compact(value, true))
      )
        continue;
      yLabels.push({ n: value, y: pos, fixed: false });
    }
  }
  const ticks = width > 480 ? 4n : 2n;
  const tickList = [];
  const endpoints = [shortTick(a.left), shortTick(a.right)];
  const relative = endpoints[0] === endpoints[1] && a.right > a.left;
  for (let i = 0n; i <= ticks; i++) {
    const value = a.left + ((a.right - a.left) * i) / ticks;
    const label = (relative ? '+' : '') + shortTick(relative ? value - a.left : value);
    if (i && value === a.left) continue;
    if (
      i &&
      i < ticks &&
      (X(value) - left < 76 ||
        right - X(value) < 90 ||
        tickList.some((tick) => tick.label === label || Math.abs(X(tick.value) - X(value)) < 78))
    )
      continue;
    tickList.push({ value, label });
  }
  const desc = t(
    'Lost on ' +
      displayId(project, a.model) +
      ' from ' +
      count(a.left) +
      ' to ' +
      count(a.right) +
      '. A costs ' +
      money(a.baseline) +
      '. B spans ' +
      interval(a.report.low.bUsd, a.report.high.bUsd) +
      '.',
    displayId(project, a.model) +
      ' 少命中 ' +
      count(a.left) +
      ' 至 ' +
      count(a.right) +
      ' 个。A 费用为 ' +
      money(a.baseline) +
      '，B 费用为 ' +
      interval(a.report.low.bUsd, a.report.high.bUsd) +
      '。',
  );
  return h`<svg class="graph" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${desc}">
    <defs><linearGradient id="wash" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="${bottom}">
      <stop offset="0" stop-color="#309d80" stop-opacity="0.21"/><stop offset="1" stop-color="#309d80" stop-opacity="0.035"/>
    </linearGradient></defs>
    ${yLabels.map(
      ({ n, y, fixed }) => h`<g>
      ${!fixed && h`<line x1="${left}" x2="${right}" y1="${y}" y2="${y}" stroke="#e3ebe6"/>`}
      <text x="${left - 10}" y="${y + 4}" fill="${fixed ? '#964416' : '#526962'}" text-anchor="end" font-weight="${fixed ? 700 : 450}">${compact(n, true)}</text>
    </g>`,
    )}
    ${tickList.map(
      ({ value, label }) => h`<g>
      <line x1="${X(value)}" x2="${X(value)}" y1="${top}" y2="${bottom}" stroke="#e7efeb" stroke-dasharray="3 5"/>
      <text x="${X(value)}" y="${height - 7}" text-anchor="${value === a.right ? 'end' : value === a.left ? 'start' : 'middle'}" fill="#526962">${label}</text>
    </g>`,
    )}
    <polygon points="${low} ${area}" fill="${bound ? '#c8eddf' : 'url(#wash)'}"/>
    <polyline points="${low}" fill="none" stroke="#087c65" stroke-linecap="round" stroke-width="3" stroke-linejoin="round"/>
    ${bound && h`<polyline points="${high}" fill="none" stroke="#087c65" stroke-linecap="round" stroke-width="3" stroke-linejoin="round"/>`}
    <line x1="${left}" x2="${right}" y1="${base}" y2="${base}" stroke="#bf5f25" stroke-width="2" stroke-dasharray="6 5"/>
    ${switchLine(a, X, base, left, right)}
    <line x1="${cx}" x2="${cx}" y1="${top - 1}" y2="${bottom}" stroke="#16473e" stroke-dasharray="3 4" stroke-width="1.4"/>
    ${[...new Set([p.low, p.high])].map(
      (n) => h`<g>
      <circle cx="${cx}" cy="${Y(n)}" r="11" fill="#00805d" fill-opacity=".13"/>
      <circle cx="${cx}" cy="${Y(n)}" r="6" fill="#08614f" stroke="#fff" stroke-width="2.5"/>
    </g>`,
    )}
  </svg>`;
}

export function fixedBars(project) {
  const { report } = project.axis,
    b = pico(report.low.bUsd),
    a = pico(report.aUsd);
  return h`<div class="fixed-bars">${[
    ['A', a],
    ['B', b],
  ].map(
    ([label, value]) => h`<div>
      <div class="between"><b>${label}</b><strong class="num">${money(value)}</strong></div>
      <div class="rail"><i class="bar-${label}" style="width:${100 * ratio(value, max(a, b))}%"></i></div>
    </div>`,
  )}</div>`;
}
