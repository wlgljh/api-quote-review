import { measurementChoices } from '../src/measurement.mjs';
import { complement, readingBands } from '../src/readings.mjs';
import { measurementTarget } from '../src/project.mjs';
import { review } from '../src/quote.mjs';
import { constrain } from '../src/sweep.mjs';
import { integer } from './edit-model.js';
import { h, id, t, icon, money, count, displayId, titles, fill, interval } from './ui.js';

// The chart needs a monotone axis. The most informative measurement can be
// a different row, so never attach the chart's cutoffs to this suggestion.
export function guidance(p, plan) {
  const { best, width } = plan;
  const name = displayId(p, best.model);
  if (best.remaining === width) {
    return {
      title: t('Check more than one model if you can.', '尽量多核对几个模型'),
      text: t(
        'One count may leave the full ' +
          money(width) +
          ' spread. Enter any exact reading or limit to see what it rules out.',
        '只查一行，费用范围仍可能相差 ' +
          money(width) +
          '。先填入手头的实测值或界限，看看能排除哪些情况。',
      ),
    };
  }
  return {
    title: t('Check ' + name + ' first.', '建议先核对「' + name + '」'),
    text:
      best.remaining === 0n
        ? t(
            'B’s total varies by ' +
              money(width) +
              '. An exact lost-token count for this model determines the bill.',
            'B 的最高与最低费用相差 ' +
              money(width) +
              '。只要查清这个模型少命中的确切数量，就能算出 B 的费用。',
          )
        : t(
            'Measuring this model exactly narrows the spread in B’s bill from ' +
              money(width) +
              ' to at most ' +
              money(best.remaining) +
              '. No other single row guarantees a tighter range.',
            '查清这个模型少命中的确切数量后，B 的费用差距会从 ' +
              money(width) +
              ' 缩到最多 ' +
              money(best.remaining) +
              '。只查一行时，这个选择能保证的范围最窄。',
          ),
  };
}

function hint(plan, row) {
  if (!row.remaining)
    return t('An exact count determines B’s bill.', '填入确切数量即可算出 B 的费用。');
  if (row.remaining === plan.width)
    return t(
      'Even an exact count may leave the full ' + money(plan.width) + ' spread.',
      '即使知道确切数量，费用仍可能相差 ' + money(plan.width) + '。',
    );
  return t(
    'With an exact count, B’s possible bills differ by at most ' + money(row.remaining) + '.',
    '知道确切数量后，B 的费用最多相差 ' + money(row.remaining) + '。',
  );
}

function fields(p, plan, target, x, selected) {
  return h`<form id="measurement" novalidate>
    <div class="counter-row">
      <div class="field">
        <label for="measure-model">${t('Model to check', '要核对的模型')}</label>
        <select id="measure-model" aria-describedby="measure-gain">${plan.choices.map(
          (r) =>
            h`<option value="${r.model}" ${r === target && 'selected'}>${r.row} · ${displayId(p, r.model)}${plan.choices.length > 2 && r === plan.best && r.remaining < plan.width ? t(' · Suggested', ' · 建议') : ''}</option>`,
        )}</select>
      </div>
      <div class="field">
        <label for="measure-counter">${t('B’s cached input', 'B 的缓存读数')}</label>
        <select id="measure-counter" aria-describedby="measure-source">
          <option value="lost">${t('Lost', '少命中量')}</option>
          <option value="retained">${t('Retained', '保留量')}</option>
        </select>
      </div>
    </div>
    <small id="measure-gain" aria-live="polite"></small>
    <div class="reading-row">
      <div class="field"><label for="predicate">${t('Condition', '已知条件')}</label>
        <select id="predicate">${[
          ['exact', t('Exactly', '恰好等于')],
          ['max', t('At most', '最多')],
          ['min', t('At least', '至少')],
        ].map(
          ([k, v]) => h`<option value="${k}" ${selected === k && 'selected'}>${v}</option>`,
        )}</select>
      </div>
      <div class="field">
        <label for="measured-count" id="measure-label"></label>
        <input id="measured-count" class="num" type="text" inputmode="numeric" value="${x === null ? '' : count(x)}" placeholder="${t('Whole tokens', '填写整数')}" autocomplete="off" aria-describedby="measure-info measure-error">
      </div>
    </div>
    <small id="measure-info"></small>
    <span class="error" id="measure-error" role="alert"></span>
    <small id="measure-prefill" ${x === null && 'hidden'}>${t(
      'The cutoff is simulated. Check it against your records first.',
      '这里预填的是模拟临界点，请先对照记录确认。',
    )}</small>
    <div id="measure-preview" role="status" aria-live="polite" aria-atomic="true"></div>
    <details id="reading-detail">
      <summary>${t('Which exact counts settle the choice?', '查到多少就能选报价？')}</summary>
      <div id="reading-bands"></div>
    </details>
    <small id="measure-source">${t(
      'Use cached input tokens for this row. A request hit rate cannot replace a count. Previewing leaves the comparison unchanged.',
      '填写这一行的缓存输入 Token 数。请求命中率不能代替数量。预览不会改变当前对比。',
    )}</small>
    <div class="dialog-choices">
      <button type="button" data-action="close" class="btn soft">${t('Cancel', '取消')}</button>
      <button type="submit" id="use-measurement" class="btn primary">${t('Apply and compare', '应用并重算')}${icon('arrow', 16)}</button>
    </div>
  </form>`;
}

function totalOf(p, model) {
  return BigInt(p.input.rows.find((r) => r.model === model).read);
}

function readingRange(p, target, counter) {
  const read = totalOf(p, target.model);
  const { left, right } = target;
  return counter === 'lost'
    ? { left, right, read }
    : { left: read - right, right: read - left, read };
}

const sign = (kind) => ({ min: '≥', max: '≤', exact: '=' })[kind];
function describe(unit, { kind, n }) {
  return (
    (unit === 'lost' ? t('Lost', '少命中') : t('Retained', '保留')) +
    ' ' +
    sign(kind) +
    ' ' +
    count(n)
  );
}

export function readingNote(p, { model, kind, n, counter }) {
  const label = displayId(p, model);
  const message =
    t('Additional assumption · lost on ' + label, '已加入试算条件 · ' + label + '少命中量') +
    ' ' +
    sign(kind) +
    ' ' +
    count(n);
  if (counter === 'lost') return message;
  return (
    t('Additional assumption · ', '已加入试算条件 · ') +
    label +
    ' · ' +
    describe('retained', complement(totalOf(p, model), kind, n)) +
    ' (' +
    describe('lost', { kind, n }) +
    ')'
  );
}

// Both preview and submit normalize to the same model-specific loss range.
// Read the inputs afresh on submit. Never commit a cached preview.
export function readMeasurement(p, selectedRow) {
  const counter = id('measure-counter').value;
  const model = id('measure-model').value;
  const target = selectedRow?.model === model ? selectedRow : measurementTarget(p, model);
  const { left, right, read } = readingRange(p, target, counter);
  const clean = integer(id('measured-count').value);
  const unitKind = id('predicate').value;
  const value = clean === null ? null : BigInt(clean);
  if (value === null || value < left || value > right)
    return {
      problem: t('Choose a whole count inside the feasible range.', '请填写可行范围内的整数。'),
    };
  if ((unitKind === 'min' && value === left) || (unitKind === 'max' && value === right))
    return {
      problem: t(
        'This limit is already implied. Try a tighter limit or the exact count.',
        '此条件已满足。请提供更严格的界限或确切数量。',
      ),
    };
  const { kind, n } =
    counter === 'retained' ? complement(read, unitKind, value) : { kind: unitKind, n: value };
  return { model, kind, n, counter };
}

function preview(p, target) {
  const field = id('measured-count');
  const panel = id('measure-preview');
  panel.hidden = false;
  const choice = readMeasurement(p, target);
  if (choice.problem) {
    fill(
      panel,
      h`<span class="reading-prompt">${field.value.trim() ? choice.problem : t('Enter a count to preview the bill before applying it.', '填入数量后，在这里预览重新计算的费用。')}</span>`,
    );
    panel.removeAttribute('data-result');
    return;
  }
  const { model, n, kind } = choice;
  const { left, right } = target;
  const next = review(
    constrain(p.input, model, kind === 'max' ? left : n, kind === 'min' ? right : n),
    p.terms,
  );
  const held = complement(totalOf(p, model), kind, n);
  panel.dataset.result = next.result;
  fill(
    panel,
    h`
    <div class="reading-conversion"><span>${describe('retained', held)}</span> ${t('means', '即')} <span>${describe('lost', choice)}</span></div>
    <div class="reading-verdict"><strong>${t('Preview · ', '预览 · ')}${titles()[next.result]}</strong></div>
    <div class="reading-price">A ${money(next.aUsd)} <span>·</span> B ${interval(next.low.bUsd, next.high.bUsd)}</div>`,
  );
}

function showBands(p, target, counter) {
  const bands = readingBands(p, target.model, counter);
  const title =
    counter === 'lost' ? t('Lost tokens', '少命中量') : t('Retained tokens', '保留量');
  fill(
    id('reading-bands'),
    h`<p>${displayId(p, target.model)} · ${title}</p>
    ${bands.map(
      (b) => h`<div class="reading-band" data-result="${b.decision}">
      <span>${b.lo === b.hi ? count(b.lo) : count(b.lo) + ' – ' + count(b.hi)}</span>
      <b>${titles()[b.decision]}</b>
    </div>`,
    )}
    <small>${t('Each row assumes an exact count. For an upper or lower limit, use the preview above.', '这里按确切数量分段。只知道上限或下限时，请以上方条件预览为准。')}</small>`,
  );
}

export function openMeasurement(p, x, kind, modal, demo = false) {
  const plan = measurementChoices(p);
  let target = kind ? plan.choices.find((r) => r.model === p.axis.model) : plan.best;
  modal(
    t('Check cached tokens', '核对缓存读数'),
    fields(p, plan, target, kind ? x : null, kind ?? 'exact'),
  );
  const selector = id('measure-model'),
    field = id('measured-count');
  const condition = id('predicate'),
    unit = id('measure-counter');
  const info = id('measure-info');
  let counter = 'lost';
  function clearError() {
    field.removeAttribute('aria-invalid');
    id('measure-error').textContent = '';
  }
  function refresh() {
    clearError();
    id('measure-prefill').hidden = true;
    preview(p, target);
  }
  function setRow() {
    const { left, right, read } = readingRange(p, target, counter);
    clearError();
    id('measure-gain').textContent = hint(plan, target);
    id('measure-label').textContent =
      counter === 'lost' ? t('Lost tokens', '少命中数量') : t('Retained tokens', '保留数量');
    fill(
      info,
      h`<span>${t('Feasible range  ', '可行范围  ')}${count(left)} – ${count(right)}</span> <span>${t('A cached ', 'A 原命中 ')}${count(read)}</span>`,
    );
    showBands(p, target, counter);
    preview(p, target);
  }
  field.oninput = refresh;
  condition.onchange = () => {
    if (!demo && !id('measure-prefill').hidden) field.value = '';
    refresh();
  };
  // Changing counter must not silently turn the same digits into a different assumption.
  unit.onchange = () => {
    if (counter === unit.value) return;
    if (demo && id('reading-next')) id('measure-prefill').hidden = true;
    const clean = integer(field.value);
    const read = totalOf(p, target.model);
    if (clean !== null && BigInt(clean) <= read) {
      const flipped = complement(read, condition.value, BigInt(clean));
      field.value = count(flipped.n);
      condition.value = flipped.kind;
    }
    counter = unit.value;
    setRow();
  };
  selector.onchange = () => {
    target = plan.choices.find((r) => r.model === selector.value);
    field.value = '';
    condition.value = 'exact';
    id('measure-prefill').hidden = true;
    setRow();
  };
  if (demo) {
    unit.value = 'retained';
    unit.onchange();
    id('reading-detail').open = true;
    const prompt = id('measure-prefill');
    fill(
      prompt,
      h`<span id="reading-progress"></span>
      <button type="button" class="link" id="reading-next" aria-controls="measure-preview"></button>`,
    );
    // One less retained token changes a guarantee into uncertainty.
    // Making that same reading exact is a different assumption again.
    const kept = totalOf(p, target.model) - x;
    const steps = [
      { kind: 'min', n: kept },
      { kind: 'min', n: kept - 1n },
      { kind: 'exact', n: kept - 1n },
    ];
    const next = id('reading-next');
    let pos = 0;
    function caption() {
      id('reading-progress').textContent =
        t('Fictional example ', '虚构示例 ') + (pos + 1) + ' / 3';
      const upcoming = steps[(pos + 1) % steps.length];
      next.textContent = t('Try ', '试试') + describe('retained', upcoming) + ' →';
    }
    next.onclick = () => {
      if (prompt.hidden || counter !== 'retained') return;
      pos = (pos + 1) % steps.length;
      field.value = count(steps[pos].n);
      condition.value = steps[pos].kind;
      caption();
      preview(p, target);
    };
    caption();
    // Keep the demonstration readable on mobile without summoning a keyboard.
    unit.focus({ preventScroll: true });
    return;
  }
  setRow();
  if (plan.choices.length > 2 && !kind) selector.focus();
  else {
    field.focus();
    field.select();
  }
}
