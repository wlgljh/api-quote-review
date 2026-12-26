import { isLabel, projectOf } from '../src/project.mjs';
import { max } from '../src/sweep.mjs';
import { t, count } from './ui.js';

export const basisFields = ['input', 'read', 'output', 'lostAtLeast', 'lostAtMost'];
export const rateFields = ['fresh', 'read', 'output'];
export const rateKeys = ['A', 'B'].flatMap((plan) => rateFields.map((k) => plan + '_' + k));

export function rowDraft(key, rates, row, label = '') {
  const result = { key, label, basis: row?.basis ?? 'inclusive' };
  for (const name of basisFields) result[name] = row?.[name] ?? '';
  for (const name of rateKeys) {
    const [plan, k] = name.split('_');
    result[name] = rates?.[plan][k] ?? '';
  }
  return result;
}
export function draftOf(p) {
  return {
    kept: p.input.retained,
    rows: p.input.rows.map((row) =>
      rowDraft(
        row.model,
        p.terms.tariff.models[row.model],
        row,
        Object.hasOwn(p.labels, row.model) ? p.labels[row.model] : '',
      ),
    ),
  };
}
export function add(draft) {
  if (draft.rows.length >= 128) return;
  let n = draft.rows.length + 1;
  while (draft.rows.some((row) => row.key === 'model_' + n)) n++;
  const row = rowDraft('model_' + n);
  draft.rows.push(row);
  return row;
}

const norm = (value) =>
  value
    .trim()
    .replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 65296))
    .replaceAll('，', ',')
    .replaceAll('．', '.');
const wholePattern = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
const whole = (value) => value.replaceAll(',', '').replace(/^0+(?=\d)/, '');
export function integer(text) {
  const value = norm(text);
  if (text.length > 96 || !wholePattern.test(value)) return null;
  const result = whole(value);
  return result.length <= 24 ? result : null;
}
export function price(text) {
  const value = norm(text);
  // Keep the decimal point unambiguous even in locales that use decimal commas.
  if (text.length > 96 || !/^(?:\d+(?:\.\d{1,6})?|\.\d{1,6})$/.test(value)) return null;
  const [int, tail] = value.split('.');
  const prefix = whole(int || '0');
  return prefix.length > 9 ? null : prefix + (tail ? '.' + tail : '');
}

export function changeBasis(row, to) {
  if (to === row.basis) return true;
  const input = integer(row.input),
    read = integer(row.read);
  if (input !== null && read !== null) {
    const newValue = BigInt(input) + (to === 'fresh' ? -1n : 1n) * BigInt(read);
    if (newValue < 0n || integer(String(newValue)) === null) return false;
    row.input = String(newValue);
  } else if (row.input.trim() && row.read.trim()) return false;
  row.basis = to;
  return true;
}

export function readTotal(draft) {
  const nums = draft.rows.map((row) => integer(row.read));
  return nums.includes(null) ? null : nums.reduce((n, v) => n + BigInt(v), 0n);
}
export function validate(draft, proof) {
  const errors = new Map(),
    rows = [],
    entries = [],
    labels = [],
    used = new Set();
  let least = 0n,
    most = 0n,
    allLimits = true;
  const required = t('Enter a value. Use 0 for none.', '请填写数值，没有时填 0。');
  const countMessage = t('Use a whole count of up to 24 digits.', '请输入不超过 24 位的非负整数。');
  function bad(key, reason) {
    if (!errors.has(key)) errors.set(key, reason);
  }
  for (const row of draft.rows) {
    const key = row.key;
    const label = row.label.trim();
    if (label && !isLabel(label))
      bad(key + '-label', t('Use up to 48 plain characters.', '请使用不超过 48 个普通字符。'));
    const shown = (label || key).normalize('NFC').toLowerCase();
    if (used.has(shown))
      bad(key + '-label', t('Choose a distinct model name.', '请使用不同的模型名称。'));
    used.add(shown);
    if (label) labels.push([key, label]);
    const data = { model: key, basis: row.basis };
    const values = { A: {}, B: {} };
    for (const name of basisFields) {
      if (name.startsWith('lost') && !row[name].trim()) continue;
      const value = integer(row[name]);
      if (value === null) bad(key + '-' + name, row[name].trim() ? countMessage : required);
      else data[name] = value;
    }
    for (const name of rateKeys) {
      const [plan, k] = name.split('_');
      const value = price(row[name]);
      if (value === null)
        bad(
          key + '-' + name,
          row[name].trim()
            ? t(
                'Use 0–999999999.999999 with a decimal point.',
                '请输入 0 至 999999999.999999，最多 6 位小数。',
              )
            : required,
        );
      else values[plan][k] = value;
    }
    if (
      data.read !== undefined &&
      data.input !== undefined &&
      data.basis === 'inclusive' &&
      BigInt(data.input) < BigInt(data.read)
    )
      bad(
        key + '-input',
        t('Total input must include all cache reads.', '含缓存的输入总量不能小于缓存读取量。'),
      );
    const minLoss = BigInt(data.lostAtLeast ?? 0),
      maxLoss = BigInt(data.lostAtMost ?? data.read ?? 0);
    if (data.read !== undefined) {
      const reads = BigInt(data.read);
      if (minLoss > reads)
        bad(key + '-lostAtLeast', t('Minimum exceeds reads.', '下限不能超过缓存读取量。'));
      if (maxLoss > reads)
        bad(key + '-lostAtMost', t('Maximum exceeds reads.', '上限不能超过缓存读取量。'));
      if (minLoss > maxLoss && minLoss <= reads)
        bad(key + '-lostAtMost', t('Maximum is below minimum.', '上限不能低于下限。'));
    }
    if (['read', 'lostAtLeast', 'lostAtMost'].some((k) => errors.has(key + '-' + k)))
      allLimits = false;
    least += minLoss;
    most += maxLoss;
    entries.push([key, values]);
    rows.push(data);
  }
  const kept = integer(draft.kept),
    total = readTotal(draft);
  if (kept === null) bad('kept', draft.kept.trim() ? countMessage : required);
  else if (allLimits && total !== null) {
    const lo = max(total - most, 0n),
      hi = total - least;
    if (BigInt(kept) < lo || BigInt(kept) > hi)
      bad(
        'kept',
        t(
          'Given these reads and limits, enter ' +
            count(lo) +
            ' to ' +
            count(hi) +
            ' retained tokens.',
          '按当前缓存量和损失上下限，保留量应为 ' + count(lo) + ' 至 ' + count(hi) + '。',
        ),
      );
  }
  if (errors.size) return { errors };
  const input = { unit: 'cached_input_tokens', retained: kept, rows };
  return {
    errors,
    project: projectOf(input, Object.fromEntries(entries), Object.fromEntries(labels), proof),
  };
}
