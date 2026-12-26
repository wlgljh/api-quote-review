import { measurementChoices } from '../src/measurement.mjs';
import { h, id, t, icon, money, count, displayId } from './ui.js';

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
function range(row) {
  return t('Feasible range  ', '可行范围  ') + count(row.left) + ' – ' + count(row.right);
}

function fields(p, plan, target, x, selected) {
  const { model } = target;
  return h`<form id="measurement" novalidate>
    <div class="field">
      <label for="measure-model">${t('Model to check', '要核对的模型')}</label>
      <select id="measure-model" aria-describedby="measure-gain">${plan.choices.map(
        (r) =>
          h`<option value="${r.model}" ${r.model === model && 'selected'}>${r.row} · ${displayId(p, r.model)}${plan.choices.length > 2 && r === plan.best && r.remaining < plan.width ? t(' · Suggested', ' · 建议') : ''}</option>`,
      )}</select>
      <small id="measure-gain" aria-live="polite">${hint(plan, target)}</small>
    </div>
    <div class="field">
      <label for="predicate">${t('What do you know?', '已知条件')}</label>
      <select id="predicate">${[
        ['exact', t('Exactly', '恰好等于')],
        ['max', t('At most', '最多')],
        ['min', t('At least', '至少')],
      ].map(
        ([k, v]) => h`<option value="${k}" ${selected === k && 'selected'}>${v}</option>`,
      )}</select>
    </div>
    <div class="field">
      <label for="measured-count">${t('Lost tokens', '少命中数量')}</label>
      <input id="measured-count" class="num" type="text" inputmode="numeric" value="${x === null ? '' : count(x)}" autocomplete="off" aria-describedby="measure-info measure-error">
      <small id="measure-info">${range(target)}</small>
      <span class="error" id="measure-error" role="alert"></span>
    </div>
    <p id="measure-prefill" class="muted" ${x === null && 'hidden'}>${t(
      'This is a simulated cutoff. Confirm it against your records before using it.',
      '已预填模拟的临界点。请先对照记录确认这个条件。',
    )}</p>
    <p class="muted">${t(
      'Enter lost cached input tokens. A request hit rate cannot replace this count. You can undo the change.',
      '请填写少命中的缓存输入 Token 数，不能用请求命中率代替。应用后可以撤销。',
    )}</p>
    <div class="dialog-choices">
      <button type="button" data-action="close" class="btn soft">${t('Cancel', '取消')}</button>
      <button type="submit" id="use-measurement" class="btn primary">${t('Recalculate', '应用并重算')}${icon('arrow', 16)}</button>
    </div>
  </form>`;
}

export function openMeasurement(p, x, kind, modal) {
  const plan = measurementChoices(p);
  const target = kind ? plan.choices.find((r) => r.model === p.axis.model) : plan.best;
  modal(
    t('Check a count', '核对少命中量'),
    fields(p, plan, target, kind ? x : null, kind ?? 'exact'),
  );
  const selector = id('measure-model');
  const field = id('measured-count');
  const clear = () => {
    field.removeAttribute('aria-invalid');
    id('measure-error').textContent = '';
    id('measure-prefill').hidden = true;
  };
  field.oninput = clear;
  id('predicate').onchange = () => {
    if (!id('measure-prefill').hidden) field.value = '';
    clear();
  };
  selector.onchange = () => {
    const row = plan.choices.find((r) => r.model === selector.value);
    field.value = '';
    id('predicate').value = 'exact';
    clear();
    id('measure-info').textContent = range(row);
    id('measure-gain').textContent = hint(plan, row);
  };
  if (plan.choices.length > 2 && !kind) selector.focus();
  else {
    field.focus();
    field.select();
  }
}
