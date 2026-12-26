import { measurementPlan } from '../src/measurement.mjs';
import { guidance } from './measurement.js';
import {
  h,
  t,
  id,
  fill,
  icon,
  money,
  interval,
  count,
  diff,
  displayId,
  pct,
  titles,
  jumpToModel,
} from './ui.js';
import { pico } from '../src/sweep.mjs';
import { usd, readRules } from '../src/quote.mjs';

export function breakdown(project, witness) {
  const { offers } = readRules(project.terms);
  const byId = new Map(witness.allocation.map((row) => [row.model, row]));
  return project.input.rows.map((row) => {
    const key = row.model;
    const v = byId.get(key);
    const fresh = BigInt(row.input) - (row.basis === 'inclusive' ? BigInt(row.read) : 0n);
    const a = [fresh, BigInt(row.read), BigInt(row.output)];
    const b = [BigInt(v.freshB), BigInt(v.retained), BigInt(v.output)];
    const prices = offers.get(key);
    const terms = ['fresh', 'read', 'output'].map((k, i) => ({
      k,
      a: a[i],
      b: b[i],
      ra: project.terms.tariff.models[key].A[k],
      rb: project.terms.tariff.models[key].B[k],
      ca: usd(a[i] * prices.A[k]),
      cb: usd(b[i] * prices.B[k]),
    }));
    return {
      row,
      v,
      terms,
      key,
      name: displayId(project, key),
      lossRate: usd((prices.B.fresh - prices.B.read) * 1000000n),
      gap: usd(pico(v.bUsd) - pico(v.aUsd)),
    };
  });
}

const basisName = (basis) =>
  basis === 'inclusive' ? t('incl. reads', '含缓存') : t('fresh only', '仅普通输入');
const feeNames = () => ({
  fresh: t('Fresh input', '普通输入'),
  read: t('Cache read', '缓存读取'),
  output: t('Output', '输出'),
});
const cell = (label, value, cls = 'num') =>
  h`<td data-label="${label}" class="${cls}">${value}</td>`;

export function itemSection(p) {
  return h`<section class="detail surface" aria-labelledby="detail-title">
    <div class="between detail-heading">
      <h2 id="detail-title">${t('Check the arithmetic', '核对费用明细')}</h2>
      <button class="link" data-nav="edit">${icon('edit', 16)}${t('Edit inputs', '修改输入')}</button>
    </div>
    ${jumpToModel(p.input.rows.map(({ model }) => [model, displayId(p, model)]))}
    <div id="detail-live"></div>
    <details class="rules"><summary>${t('What this comparison covers', '适用范围和计算方法')}</summary>
      <div class="prose">
        <p>${t(
          'Use the same deduplicated text workload on both offers. For A, subtract cache reads only when input includes them. For B, every lost read becomes fresh input. Outputs stay fixed. No new hits are assumed.',
          '两份报价使用同一组去重后的文本用量。若 A 的输入已含缓存，从中减去缓存读取量得到普通输入。换到 B 后，少命中的每个 Token 改按普通输入计费。假定输出量不变，也没有新增缓存命中。',
        )}</p>
        <p>${t(
          'Cost = (fresh × fresh rate + reads × read rate + output × output rate) ÷ 1,000,000. The extra cost of losing a read is the difference between B’s fresh and read rates. Start at the minimum losses. Assign each remaining lost token to the cheapest available model first for the lower bill. Reverse that order for the upper bill.',
          '费用 =（普通输入 × 普通输入单价 + 缓存读取 × 缓存单价 + 输出 × 输出单价）÷ 1,000,000。每个少命中的代价取决于 B 的普通输入单价与缓存单价之差。先满足每个模型的损失下限，再从差价最低的模型依次分配剩余损失，可得最低费用。反过来分配可得最高费用。',
        )}</p>
        <p>${t(
          'Use linear USD prices. Excludes cache creation, images, audio, tools, tax, credits, tiers, minimums and per-request rounding. The plotted coordinates are approximate. Decisions and tables use exact integers before rounding.',
          '只适用于线性美元报价。不含缓存写入、图片、音频、工具、税费、抵扣、阶梯价、最低消费或逐请求取整。图形位置取近似值，表格和判断使用取整前的精确数值。',
        )}</p>
      </div>
    </details>
  </section>`;
}

function detail(p, r, edge, open, rows, choices) {
  const w = r[edge];
  const fields = [
    t('Model', '模型'),
    t('Reads on A', 'A 缓存读取'),
    t('Lost', '少命中'),
    t('Kept on B', 'B 保留'),
    t('Cost A', 'A 费用'),
    t('Cost B', 'B 费用'),
    'B − A',
  ];
  return h`<div class="detail-intro between"><p class="muted">${
    p.axis.left === p.axis.right
      ? t(
          'Only feasible split. Expand a model for its charges.',
          '只有一种可行分配。展开模型查看计费过程。',
        )
      : t(
          'At the selected count. Expand a model for its charges.',
          '按当前试算值计算。展开模型查看计费过程。',
        )
  }</p>
    <div id="allocations" class="segmented" role="group" ${!choices && 'hidden'} aria-label="${t('Allocation to display', '显示的分配方案')}">
      ${['low', 'high'].map((v) => h`<button data-edge="${v}" aria-pressed="${String(edge === v)}">${v === 'low' ? t('Lowest B', 'B 最低') : t('Highest B', 'B 最高')}</button>`)}
    </div>
  </div>
  <table class="cost-table">
    <caption class="sr-only">${t('Costs by model and displaced cache tokens', '分模型费用及少命中的缓存 Token 数')}</caption>
    <thead><tr>${fields.map((label) => h`<th scope="col">${label}</th>`)}</tr></thead>
    <tbody>
      ${rows.map(
        ({ name, v, row, gap, key }) => h`<tr>
        <th scope="row"><button class="link" data-row="${key}" aria-expanded="${String(open.has(key))}" aria-controls="fees-${key}">${icon('next', 15)}${name}</button></th>
        ${[count(row.read), count(v.lost), count(v.retained), money(v.aUsd), money(v.bUsd), diff(gap)].map((n, i) => cell(fields[i + 1], n))}
      </tr>
      <tr class="fee-line" data-lost="${v.lost}" id="fees-${key}" ${!open.has(key) && 'hidden'}><td colspan="7"></td></tr>`,
      )}
    </tbody>
    <tfoot><tr><th scope="row">${t('Total', '合计')}</th>${[
      count(r.read),
      count(r.lost),
      count(r.retained),
      money(r.aUsd),
      money(w.bUsd),
      diff(w.bMinusAUsd),
    ].map((n, i) => cell(fields[i + 1], n))}</tr></tfoot>
  </table>`;
}

// A new case or language gets a new detail-live root. Within one root, only
// the allocation can change. Keep the row buttons, focus and open state.
export function renderDetails(p, r, edge, expanded) {
  const root = id('detail-live');
  const witness = r[edge];
  const choices = r.low.allocation.some((v, i) => v.lost !== r.high.allocation[i].lost);
  if (!root.firstElementChild) {
    const rows = breakdown(p, witness);
    fill(root, detail(p, r, edge, expanded, rows, choices));
    for (const entry of rows) {
      if (expanded.has(entry.key)) fill(id('fees-' + entry.key).firstElementChild, fees(entry));
    }
    return;
  }
  const picker = id('allocations');
  picker.hidden = !choices;
  for (const b of picker.querySelectorAll('[data-edge]'))
    b.setAttribute('aria-pressed', String(b.dataset.edge === edge));
  const changed = new Set();
  for (const row of witness.allocation) {
    const panel = id('fees-' + row.model);
    if (panel.dataset.lost === row.lost) continue;
    panel.dataset.lost = row.lost;
    const cells = panel.previousElementSibling.cells;
    cells[2].textContent = count(row.lost);
    cells[3].textContent = count(row.retained);
    cells[5].textContent = money(row.bUsd);
    cells[6].textContent = diff(pico(row.bUsd) - pico(row.aUsd));
    if (expanded.has(row.model)) changed.add(row.model);
  }
  if (changed.size) {
    for (const entry of breakdown(p, witness)) {
      if (changed.has(entry.key)) fill(id('fees-' + entry.key).firstElementChild, fees(entry));
    }
  }
  const totals = root.querySelector('tfoot tr').cells;
  totals[5].textContent = money(witness.bUsd);
  totals[6].textContent = diff(witness.bMinusAUsd);
}

export function openFees(p, r, edge, key) {
  const entry = breakdown(p, r[edge]).find((v) => v.key === key);
  fill(id('fees-' + key).firstElementChild, fees(entry));
}

function fees({ row, name, terms, lossRate }) {
  return h`<div class="fee-body">
    <p><strong>${name}</strong> · ${t('Input', '输入')} ${count(row.input)} (${basisName(row.basis)}) · ${t('B cost per million lost reads', 'B 每百万个少命中的费用变化')} ${diff(lossRate)}</p>
    <div class="fee-grid">
      ${terms.map(
        (v) => h`<div>
        <h3>${feeNames()[v.k]}</h3>
        <p class="num"><b>A</b> ${count(v.a)} × $${v.ra} / 1M = <strong>${money(v.ca)}</strong></p>
        <p class="num"><b>B</b> ${count(v.b)} × $${v.rb} / 1M = <strong>${money(v.cb)}</strong></p>
      </div>`,
      )}
    </div>
  </div>`;
}

export function nextText(p) {
  const a = p.axis;
  if (a.report.result !== 'NEED_SPLIT') return titles()[a.report.result];
  const plan = measurementPlan(p);
  if (plan) {
    const { title, text } = guidance(p, plan);
    return title + t(' ', '。') + text;
  }
  const questions = [];
  if (a.lastB !== null) questions.push('≤ ' + count(a.lastB) + ' → ' + titles().B_CHEAPER);
  if (a.report.next?.equal)
    questions.push('= ' + count(a.report.next.equal.lost) + ' → ' + titles().TIE);
  if (a.firstA !== null) questions.push('≥ ' + count(a.firstA) + ' → ' + titles().A_CHEAPER);
  if (!questions.length)
    return t(
      'Obtain per-model losses to resolve the comparison.',
      '需要多个模型的少命中量才能判定。',
    );
  return (
    t('Loss on ', '少命中量 · ') +
    displayId(p, a.model) +
    '   ' +
    questions.join('   /   ') +
    (p.input.rows.length > 2
      ? t('. Otherwise check more models.', '。其余情况继续核对其他模型。')
      : '')
  );
}

export function summary(p, x, r) {
  const q = p.axis.report;
  return [
    t('API Quote Review', 'API 报价复核') +
      ' · ' +
      (p.original ? t('Fictional example', '虚构示例') : t('Custom inputs', '自定义数据')),
    t('Cache tokens kept', '保留缓存 Token') +
      '   ' +
      count(q.retained) +
      ' / ' +
      count(q.read) +
      ' (' +
      pct(q.retained, q.read) +
      ')',
    'A   ' +
      money(q.aUsd) +
      '   ·   B   ' +
      interval(q.low.bUsd, q.high.bUsd) +
      '   ·   ' +
      titles()[q.result],
    nextText(p),
    t('Scenario · loss on ', '模拟分配 · 少命中量 ') +
      displayId(p, p.axis.model) +
      '   ' +
      count(x) +
      '   ·   B   ' +
      interval(r.low.bUsd, r.high.bUsd) +
      '   ·   B − A   ' +
      interval(r.low.bMinusAUsd, r.high.bMinusAUsd, diff),
    t(
      'USD, linear text pricing only. Assumes no new hits, extra fees or per-request rounding.',
      '仅计算线性美元文本报价。假定无新增命中、其他收费或逐请求取整。',
    ),
  ]
    .filter((line, i) => i !== 3 || q.result === 'NEED_SPLIT')
    .join('\n');
}

export function paper(p, x, simulation, edge) {
  const r = p.axis.report,
    w = simulation[edge];
  const rows = breakdown(p, w);
  const low = new Map(r.low.allocation.map((v) => [v.model, v.lost]));
  const high = new Map(r.high.allocation.map((v) => [v.model, v.lost]));
  const header = (labels) =>
    h`<thead><tr>${labels.map((v) => h`<th scope="col">${v}</th>`)}</tr></thead>`;
  return h`<div class="paper-head"><strong>API Quote Review</strong><span>${p.original ? t('Fictional example', '虚构示例') : t('Custom inputs', '自定义数据')} · USD</span></div>
    <h1>${titles()[r.result]}</h1>
    <div class="report-line"><b>A  ${money(r.aUsd)}</b><b>B  ${interval(r.low.bUsd, r.high.bUsd)}</b></div>
    <p>${t('Kept cache tokens', '保留缓存 Token')}  ${count(r.retained)} / ${count(r.read)} (${pct(r.retained, r.read)})  ·  ${t('Lost', '少命中')} ${count(r.lost)}</p>
    ${r.result === 'NEED_SPLIT' && h`<p><strong>${nextText(p)}</strong></p>`}
    <h2>1  ${t('Workload and allowed cache loss · tokens', '用量与允许的缓存损失范围 · Token')}</h2>
    <table>${header([t('Model', '模型'), t('Input basis', '输入口径'), t('Input', '输入'), t('Reads', '缓存'), t('Output', '输出'), t('Loss limits', '损失范围')])}
      <tbody>${rows.map(({ row, name }) => h`<tr><td>${name}</td><td>${basisName(row.basis)}</td><td>${count(row.input)}</td><td>${count(row.read)}</td><td>${count(row.output)}</td><td>${interval(row.lostAtLeast ?? '0', row.lostAtMost ?? row.read, count)}</td></tr>`)}</tbody>
    </table>
    ${
      r.low.bUsd !== r.high.bUsd &&
      h`<p><strong>${t('Loss at each endpoint', '两端的少命中量')}</strong> · ${t('B low / high', 'B 最低 / 最高费用')}  ${rows
        .map(
          ({ name, key }) => name + '  ' + count(low.get(key)) + ' / ' + count(high.get(key)),
        )
        .join('   ·   ')}</p>`
    }
    <h2>2  ${t('Rates · USD per million tokens', '单价 · 美元 / 百万 Token')}</h2>
    <table>${header([t('Model', '模型'), t('Offer', '报价'), ...Object.values(feeNames())])}
      <tbody>${rows.map(({ terms, name }) => ['A', 'B'].map((offer, i) => h`<tr><td>${name}</td><td>${offer}</td>${terms.map((v) => h`<td>$${i ? v.rb : v.ra}</td>`)}</tr>`))}</tbody>
    </table>
    <h2>3  ${t('One feasible allocation', '一种可行分配')}</h2>
    <p>${t('Loss on ', '少命中量 · ')}${displayId(p, p.axis.model)}   ${count(x)}  ·  B  ${interval(simulation.low.bUsd, simulation.high.bUsd)}
      ${simulation.low.bUsd !== simulation.high.bUsd && (edge === 'low' ? t(' (lower endpoint shown)', '（表中取下限）') : t(' (upper endpoint shown)', '（表中取上限）'))}</p>
    <table>${header([t('Model', '模型'), t('Lost', '少命中'), t('Kept', '保留'), t('Fresh B', 'B 普通输入'), 'A', 'B', 'B − A'])}
      <tbody>${rows.map(({ v, name, gap }) => h`<tr><td>${name}</td><td>${count(v.lost)}</td><td>${count(v.retained)}</td><td>${count(v.freshB)}</td><td>${money(v.aUsd)}</td><td>${money(v.bUsd)}</td><td>${diff(gap)}</td></tr>`)}
      <tr class="total"><td>${t('Total', '合计')}</td><td>${count(r.lost)}</td><td>${count(r.retained)}</td><td></td><td>${money(r.aUsd)}</td><td>${money(w.bUsd)}</td><td>${diff(w.bMinusAUsd)}</td></tr></tbody>
    </table>
    <div class="paper-end">
      <h2>4  ${t('Scope and evidence', '适用范围与核验依据')}</h2>
      <p>${t(
        'Same text workload. A loses no reads. On B each lost read moves to fresh input, output is fixed and no new hits occur. Multiply each count by its rate, sum and divide by 1,000,000. No cache writes, tiers, tax, extras or per-request rounding.',
        '两份报价采用同一组文本用量。A 维持原命中，B 的少命中量转为普通输入。输出不变，假定没有新增缓存命中。各项用量乘对应价格后合计，除以 1,000,000。不含写缓存、阶梯价、税费、其他费用或逐请求取整。',
      )}</p>
      <p>${t(
        'Four Knolo lookups replayed against the reference pack. Request coverage was excluded from pricing. These checks do not certify an invoice, user data or a supplier quote.',
        '已用示例包重放四条 Knolo 查询。按请求计算的命中率已从计费中排除。核验范围不包括用户数据、真实账单或供应商报价。',
      )}</p>
      <div class="pin-line">SHA-256  ${p.pin.sha256}<br>stateRoot  ${p.pin.stateRoot}</div>
      <p>github.com/wlgljh/api-quote-review  ·  v2.2.0  ·  Apache-2.0</p>
    </div>`;
}
