import { usd } from '../src/quote.mjs';
import { pico } from '../src/sweep.mjs';

export const repo = 'https://github.com/wlgljh/api-quote-review';
export const id = (key) => document.getElementById(key);
let chinese = false;
export const t = (en, zh) => (chinese ? zh : en);
export function language(zh) {
  chinese = Boolean(zh);
  document.documentElement.lang = t('en', 'zh-Hans');
}
export const nameOf = (p, key) => {
  if (Object.hasOwn(p.labels, key)) return p.labels[key];
  return key === 'small' ? t('Small', '小模型') : key === 'large' ? t('Large', '大模型') : key;
};
export const displayId = (project, key) => {
  const name = nameOf(project, key);
  const duplicate = project.input.rows.some(
    (r) => r.model !== key && nameOf(project, r.model) === name,
  );
  return duplicate ? name + ' (' + key + ')' : name;
};
export const count = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export function money(amount) {
  const raw = typeof amount === 'bigint' ? usd(amount) : amount;
  const [n, dec] = raw.replace(/^-/, '').split('.');
  return (raw.startsWith('-') ? '−' : '') + '$' + count(n) + (dec ? '.' + dec : '');
}
export function diff(amount) {
  const value = typeof amount === 'bigint' ? amount : pico(amount);
  return (value > 0n ? '+' : '') + money(value);
}
export const interval = (lo, hi, fmt = money) =>
  lo === hi ? fmt(lo) : fmt(lo) + t(' to ', ' 至 ') + fmt(hi);
export const abs = (value) => (value < 0n ? -value : value);
export function ratio(value, total) {
  return total ? Number((value * 1000000n) / total) / 1000000 : 0;
}
export function pct(value, total) {
  const a = BigInt(value),
    b = BigInt(total);
  if (!b) return '—';
  if (a > 0n && a * 1000n < b) return '<0.1%';
  if (a < b && a * 1000n > b * 999n) return '>99.9%';
  const v = (a * 1000n + b / 2n) / b;
  return ((a * 1000n) % b ? '≈' : '') + String(Number(v) / 10) + '%';
}
export const titles = () => ({
  A_CHEAPER: t('A costs less', 'A 更便宜'),
  B_CHEAPER: t('B costs less', 'B 更便宜'),
  TIE: t('Same cost', '费用相同'),
  NEED_SPLIT: t('More detail needed', '还需分模型数据'),
});

// Static markup comes from this source only. Every interpolated string,
// including model labels and imported files, is escaped by default.
class Markup {
  constructor(value) {
    this.value = value;
  }
}
function escaped(v) {
  if (v instanceof Markup) return v.value;
  if (Array.isArray(v)) return v.map(escaped).join('');
  if (v == null || v === false) return '';
  return String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
export function h(strings, ...values) {
  return new Markup(strings.reduce((out, s, i) => out + s + escaped(values[i]), ''));
}
export function fill(node, content) {
  if (!(content instanceof Markup)) throw Error('Expected template');
  node.innerHTML = content.value;
}
// Keep small comparisons compact. A large import needs a way to reach any
// row with a keyboard without stepping through every preceding price field.
export function jumpToModel(rows) {
  if (rows.length < 6) return '';
  return h`<div class="model-jump">
    <div class="field">
      <label for="jump-model">${t('Find a model', '查找模型')}</label>
      <select id="jump-model">${rows.map(
        ([key, label], i) =>
          h`<option id="jump-name-${key}" value="${key}">${i + 1} · ${label}</option>`,
      )}</select>
    </div>
    <button class="btn soft" data-action="jump" type="button">${t('Go to row', '定位')}${icon('arrow', 16)}</button>
  </div>`;
}
export function say(message) {
  id('notice').textContent = message;
}
export function goTop() {
  id('main').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
}
export function external(link, label) {
  return h`<a href="${link}" target="_blank" rel="noopener noreferrer">${label}${icon('outside', 14)}</a>`;
}

const paths = {
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-5 6-5 14 0 20 5-6 5-14 0-20Z',
  check: 'm4 12 5 5L20 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  outside: 'M13 4h7v7m0-7L9 15M9 5H4v15h15v-5',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  edit: 'm14 5 5 5M4 20l5-1L21 7l-4-4L5 15Z',
  add: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M6 18 18 6',
  undo: 'M3 10h6M3 4v6a9 9 0 1 1 1 7',
  lens: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  shield: 'M12 2 3 6v6c0 5 5 8 9 10 4-2 9-5 9-10V6Zm-4 10 3 3 5-6',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  copy: 'M9 9h12v12H9ZM4 15H3V3h12v1',
  next: 'm9 6 6 6-6 6',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5',
  print: 'M6 8V3h12v5m0 9h3V8H3v9h3m0-3h12v7H6Zm11-3h1',
  grid: 'M3 4h18v16H3ZM3 10h18M9 10v10m6-10v10M3 15h18',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9v.5',
  bar: 'M4 20V10m8 10V4m8 16v-7',
  test: 'm5 3 15 9-15 9Z',
  file: 'M6 2h8l5 5v15H5V2Zm8 0v6h5M9 12h6m-6 5h6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
};
export const icon = (name, size = 18) =>
  h`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
export const mark =
  () => h`<svg class="brand-mark" width="35" height="35" viewBox="0 0 40 40" aria-hidden="true">
  <rect fill="#113f36" width="40" height="40" rx="11"/>
  <path d="M7 23h26" stroke="#ffffff" stroke-dasharray="4 3" stroke-width="2"/>
  <path d="M8 30 18 18l6 3 8-12" fill="none" stroke="#c2f591" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="32" cy="9" r="2.6" fill="#c2f591"/></svg>`;
