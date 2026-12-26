import { review } from '../src/quote.mjs';
import { pico, constrain } from '../src/sweep.mjs';
import { center } from '../src/project.mjs';
import {
  h,
  t,
  icon,
  money,
  interval,
  pct,
  count,
  displayId,
  ratio,
  abs,
  diff,
  titles,
} from './ui.js';
import { fixedBars, track } from './chart.js';

export function verdict(p) {
  const a = p.axis,
    r = a.report;
  if (r.result === 'TIE') return t('Both offers cost the same.', '两份报价费用相同。');
  if (r.result !== 'NEED_SPLIT') {
    const winner = r.result === 'A_CHEAPER' ? 'A' : 'B';
    return a.left === a.right
      ? t('Offer ' + winner + ' costs less.', '报价 ' + winner + ' 更便宜。')
      : t(
          'Offer ' + winner + ' costs less in every split.',
          '无论怎样分配，报价 ' + winner + ' 都更便宜。',
        );
  }
  if (p.original) return t('Can 90% cache retention save money?', '缓存保留九成，能省钱吗？');
  return t('The total alone can’t settle this quote.', '只有合计用量，还不能判断谁更便宜。');
}

export function headline(p) {
  const s = p.axis,
    r = s.report,
    variable = r.low.bUsd !== r.high.bUsd;
  return h`<section class="hero">
    <div class="between">
      <div class="flex wrap-line">
        <span class="badge ${p.original ? 'sample' : 'private'}">${p.original ? t('Fictional example', '虚构示例') : t('Custom inputs', '自定义数据')}</span>
        <span class="subtle">${p.input.rows.length}${t(p.input.rows.length === 1 ? ' model' : ' models', ' 个模型')} · USD</span>
      </div>
      <button class="link inline-edit" data-nav="edit">${icon('edit', 16)}${t('Edit usage & rates', '修改用量和单价')}</button>
    </div>
    <h1>${verdict(p)}</h1>
    <p class="intro">${t('A costs ', 'A 费用为 ')}<b>${money(r.aUsd)}</b>${t('. B costs ', '，B 费用为 ')}<b>${interval(r.low.bUsd, r.high.bUsd)}</b>${t('. ', '。')}${
      variable
        ? t(
            'It depends on which models lost the ' + count(r.lost) + ' cached tokens.',
            '差别取决于少命中的 ' + count(r.lost) + ' 个缓存 Token 分别来自哪些模型。',
          )
        : r.lost === '0'
          ? t('B keeps every cached token.', 'B 保留了全部缓存命中。')
          : t(
              'The exact bill is determined under these assumptions.',
              '用当前条件可以算出确切费用。',
            )
    }</p>
  </section>`;
}

function options(s) {
  const n = s.report.next;
  const values = [s.left, s.right];
  if (s.report.result === 'NEED_SPLIT') {
    for (const x of [s.lastB, n?.equal ? BigInt(n.equal.lost) : null, s.firstA]) {
      if (x !== null) values.push(x);
    }
  }
  if (values.length === 2) values.push(center(s));
  return [...new Set(values)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function splitKnob(p, x) {
  const s = p.axis,
    point = track(s, x);
  const name = displayId(p, s.model);
  const prompt = t('Tokens lost on ' + name, name + '少命中的 Token 数');
  const bounds = count(s.left) + ' – ' + count(s.right);
  return h`<div class="flex split-label">
    <label id="knob-label" for="exact">${prompt}</label>
    <div class="stepper">
      <button id="prev" data-step="-1" aria-label="${t('One fewer lost token', '减少一个 Token')}">${icon('minus', 16)}</button>
      <input id="exact" type="text" inputmode="numeric" autocomplete="off" spellcheck="false"
        class="num" value="${count(x)}" aria-describedby="knob-hint exact-error">
      <button id="next" data-step="1" aria-label="${t('One more lost token', '增加一个 Token')}">${icon('add', 16)}</button>
    </div>
  </div>
  <p id="knob-hint" class="sr-only">${t('Whole tokens from ', '整数范围为 ')}${bounds}</p>
  <p class="error" id="exact-error" role="alert"></p>
  <div id="plot" class="plot"></div>
  <div id="track-wrap"><input type="range" id="slider" min="0" max="${point.steps}" value="${point.value}"
    step="1" aria-labelledby="knob-label" aria-describedby="knob-hint"></div>
  <div class="glance num" id="glance"></div>
  <div class="quick">
    <span>${t('Try', '试算')}</span>
    ${options(s).map((v) => h`<button class="chip num" data-split="${v}" aria-label="${t('Try ', '试算 ') + count(v) + t(' lost tokens', ' 个少命中 Token')}">${count(v)}</button>`)}
  </div>`;
}

export function workbench(p, x) {
  const { left, right, curve } = p.axis;
  const fixed = left === right;
  const band = curve.some((v) => v.low !== v.high);
  return h`<section class="bench" aria-labelledby="bench-title">
    <div class="surface exploration">
      <div class="between graph-heading">
        <h2 id="bench-title">${fixed ? t('Cost comparison', '费用对比') : t('Explore the split', '模拟损失分配')}</h2>
        <div class="legend"><span><i class="dash"></i> A</span><span><i class="solid"></i> ${band ? t('B range', 'B 范围') : 'B'}</span></div>
      </div>
      ${
        fixed
          ? h`${fixedBars(p)}<p class="muted">${t(
              'Only one allocation fits these totals and limits. Change an input to test another case.',
              '当前总量和上下限只允许一种分配。修改用量或上下限可以试算其他情况。',
            )}</p>`
          : splitKnob(p, x)
      }
      ${
        band &&
        h`<p class="subtle band-note">${t(
          'The band covers the lowest and highest B bills across the other models.',
          '阴影带表示其他模型采用不同分配时，B 费用的上下限。',
        )}</p>`
      }
    </div>
    <div id="scenario" class="live" aria-labelledby="scenario-title" role="region"></div>
  </section>`;
}

function costClass(text) {
  return text.length < 10
    ? ''
    : text.length <= 17
      ? 'wide'
      : text.length <= 28
        ? 'wider'
        : 'widest';
}
export function premium(r) {
  let lo = pico(r.low.bMinusAUsd),
    hi = pico(r.high.bMinusAUsd);
  if (lo === hi && lo === 0n) return t('Same cost as A', '与 A 同价');
  if (lo > 0n) return t(interval(lo, hi) + ' more than A', '比 A 多花 ' + interval(lo, hi));
  if (hi < 0n)
    return t(
      interval(abs(hi), abs(lo)) + ' less than A',
      '比 A 节省 ' + interval(abs(hi), abs(lo)),
    );
  return 'B − A   ' + interval(lo, hi, diff);
}

export function saySplit(p, x, r) {
  return t(
    'Lost on ' +
      displayId(p, p.axis.model) +
      ': ' +
      count(x) +
      '. B costs ' +
      interval(r.low.bUsd, r.high.bUsd) +
      '. ' +
      premium(r),
    displayId(p, p.axis.model) +
      ' 少命中 ' +
      count(x) +
      ' 个。B 费用为 ' +
      interval(r.low.bUsd, r.high.bUsd) +
      '。' +
      premium(r),
  );
}

export function live(p, x, r) {
  const a = p.axis,
    fixed = a.left === a.right;
  const equal = r.low.bUsd === r.high.bUsd;
  const amount = interval(r.low.bUsd, r.high.bUsd);
  const old = BigInt(r.read),
    kept = BigInt(r.retained),
    total = BigInt(r.lost);
  const other = p.input.rows.find((row) => row.model !== a.model);
  return h`<div class="between">
    <h2 class="live-title" id="scenario-title">${fixed ? t('Under these inputs', '按当前输入') : t('At this split', '这次模拟分配')}</h2>
    <span class="live-tag">${titles()[r.result]}</span>
  </div>
  <div class="price-block">
    <p class="price-kicker">${equal ? t('Offer B · USD', '报价 B · 美元') : t('Offer B range · USD', '报价 B 范围 · 美元')}</p>
    <p id="cost" class="price num ${costClass(amount)}">${amount}</p>
    <p id="delta" class="delta num">${premium(r)}</p>
  </div>
  <div class="a-line between"><span>${t('Offer A · fixed', '报价 A · 固定费用')}</span><b class="num">${money(r.aUsd)}</b></div>
  ${
    old
      ? h`<div class="mix">
    <div class="between"><span>${t('Cached tokens kept', '保留缓存 Token')}</span><b class="num">${count(kept)} · ${pct(kept, old)}</b></div>
    <div class="mix-track" aria-hidden="true"><i style="width:${100 * ratio(kept, old)}%"></i></div>
    <div class="between loss-line"><span>${t('Lost by model', '分模型少命中量')}</span><b class="num">${count(total)}${t(' total', ' 个')}</b></div>
    <div class="model-pair">
      <div><span><i class="dot pivot"></i>${displayId(p, a.model)}</span><b class="num">${count(x)}</b></div>
      ${other && h`<div><span><i class="dot rest"></i>${p.input.rows.length === 2 ? displayId(p, other.model) : t('All others', '其余模型合计')}</span><b class="num">${count(total - x)}</b></div>`}
    </div>
  </div>`
      : h`<p class="muted-inverse">${t(
          'No cached input in this workload. Only fresh input and output contribute to cost.',
          '这组用量没有缓存读取，只计算普通输入和输出费用。',
        )}</p>`
  }
  ${!fixed && h`<p class="caption">${t('A possible split. The full range above still applies.', '这只是一种假设，页面顶部的总费用范围仍然成立。')}</p>`}`;
}

export function decisions(p) {
  const a = p.axis,
    r = a.report;
  const label = displayId(p, a.model);
  const tie = r.next?.equal;
  const split = r.result === 'NEED_SPLIT';
  const buttons = [
    a.lastB !== null && [a.lastB, '≤', t('B wins', 'B 更低'), 'low'],
    tie && [BigInt(tie.lost), '=', t('Tie', '同价'), 'equal'],
    a.firstA !== null && [a.firstA, '≥', t('A wins', 'A 更低'), 'high'],
  ].filter(Boolean);
  const simple = a.firstA !== null && a.lastB !== null && a.lastB + 1n === a.firstA;
  const impossible = !buttons.length;
  let question = simple
    ? t(
        'Did ' + label + ' lose at least ' + count(a.firstA) + ' tokens?',
        label + '是否少命中了至少 ' + count(a.firstA) + ' 个 Token？',
      )
    : t('How many cached tokens did ' + label + ' lose?', label + ' 少命中了多少个缓存 Token？');
  let hint = simple
    ? t(
        'Test the two adjacent counts. The buttons show the exact cost at each boundary.',
        '试算相邻的两个数，看哪份报价更便宜。按钮显示各区间的边界值。',
      )
    : t(
        'These limits settle the comparison. Between them, check the remaining models.',
        '以下条件足以判定结果。没有命中这些条件时，还需核对其他模型。',
      );
  if (tie)
    hint = t(
      'The offers tie at exactly ' +
        count(tie.lost) +
        ' lost tokens. Compare either side before rounding.',
      '刚好少命中 ' + count(tie.lost) + ' 个时两份报价同价。比较两侧时保留完整精度。',
    );
  if (impossible)
    hint = t(
      'This count alone cannot guarantee a cheaper offer. Check several models.',
      '单凭这个数无法保证哪份更便宜，请核对多个模型。',
    );
  if (!split) {
    question = t('What makes the comparison conclusive?', '为什么可以确定结果？');
    const gap = r.result === 'A_CHEAPER' ? pico(r.low.bMinusAUsd) : -pico(r.high.bMinusAUsd);
    hint =
      r.result === 'TIE'
        ? t(
            'Every permitted allocation has the same total as A.',
            '所有可行分配下，B 的合计都等于 A。',
          )
        : t(
            'Even in the closest case, ' +
              (r.result === 'A_CHEAPER' ? 'A' : 'B') +
              ' saves ' +
              money(gap) +
              '.',
            '即使在差距最小的情况下，' +
              (r.result === 'A_CHEAPER' ? 'A' : 'B') +
              ' 仍可节省 ' +
              money(gap) +
              '。',
          );
  }
  return h`<section class="ask surface" aria-labelledby="ask-title">
    <div class="ask-content">
      <div class="tile-icon">${icon(split ? 'lens' : 'check', 22)}</div>
      <div><div class="eyebrow">${split ? t('What to check next', '下一步核对') : t('Decision check', '判断依据')}</div>
        <h2 id="ask-title">${question}</h2><p class="muted">${hint}</p>
        ${split && h`<button class="link measure" data-action="measure" aria-haspopup="dialog">${icon('edit', 15)}${t('Enter a measured count or limit', '填入实测数量或界限')}</button>`}
      </div>
    </div>
    ${
      split && !impossible
        ? h`<div class="answers">${buttons.map(
            ([
              x,
              sign,
              title,
              side,
            ]) => h`<button class="answer" data-bound="${side}" data-x="${x}" aria-pressed="false">
        <b class="num">${sign} ${count(x)}</b><span>${title} ${icon('arrow', 14)}</span>
      </button>`,
          )}</div>`
        : h`<button class="btn soft" data-nav="edit">${t('Review limits', '查看上下限')}${icon('next', 16)}</button>`
    }
    <div id="resolved" hidden></div>
  </section>`;
}

export function measurementFields(p, x, selected = 'exact') {
  const { model, left, right } = p.axis;
  const label = displayId(p, model);
  return h`<form id="measurement" novalidate>
    <p>${t(
      'How many previously cached tokens did ' +
        label +
        ' lose on B? Use a measured token count, not a request hit rate.',
      label + '在 B 上少命中了多少个原本命中的缓存 Token？请按 Token 填写，不能用请求命中率代替。',
    )}</p>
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
      <input id="measured-count" class="num" type="text" inputmode="numeric" value="${count(x)}" autocomplete="off" aria-describedby="measure-info measure-error">
      <small id="measure-info">${t('Feasible range', '可行范围')}   ${count(left)} – ${count(right)}</small>
      <span class="error" id="measure-error" role="alert"></span>
    </div>
    <p class="muted">${t(
      'Prefilled from the simulation. Check it against your source before applying. This changes the case in memory. You can undo it.',
      '已预填当前模拟值。请先对照数据来源确认，再更新试算。这项修改保留在内存中，可以撤销。',
    )}</p>
    <div class="dialog-choices">
      <button type="button" data-action="close" class="btn soft">${t('Cancel', '取消')}</button>
      <button type="submit" id="use-measurement" class="btn primary">${t('Apply & recalculate', '应用并重算')}${icon('arrow', 16)}</button>
    </div>
  </form>`;
}

export function explainBound(p, side, x) {
  const a = p.axis,
    lo = side === 'low' ? a.left : x,
    hi = side === 'high' ? a.right : x;
  const narrowed = review(constrain(p.input, a.model, lo, hi), p.terms);
  const name = displayId(p, a.model);
  return h`<p><b>${titles()[narrowed.result]}${t('.', '。')}</b> ${t(
    'If the lost count on ' +
      name +
      ' is ' +
      interval(lo, hi, count) +
      ', B costs ' +
      interval(narrowed.low.bUsd, narrowed.high.bUsd) +
      '.',
    '若 ' +
      name +
      ' 少命中 ' +
      interval(lo, hi, count) +
      ' 个，B 费用为 ' +
      interval(narrowed.low.bUsd, narrowed.high.bUsd) +
      '。',
  )} ${t('The original inputs are unchanged.', '原始输入已保留。')}</p>
  <div class="flex wrap-line"><button class="link" data-action="use-bound" data-kind="${side === 'low' ? 'max' : side === 'high' ? 'min' : 'exact'}">${icon('edit', 15)}${t('Use this limit', '应用此条件')}</button>
  <button class="link" data-back-mid>${icon('undo', 15)}${t('Back to midpoint', '恢复中点')}</button></div>`;
}
