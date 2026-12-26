import { h, t, icon, count, pct, id, jumpToModel } from './ui.js';
import { integer, readTotal, rateFields, changeBasis } from './edit-model.js';

function field(base, name, title, value, mode = 'numeric', placeholder = '', hint = '') {
  const key = base ? base + '-' + name : name;
  return h`<div class="field">
    <label for="f-${key}">${title}</label>
    <input type="text" inputmode="${mode}" class="${mode === 'text' ? '' : 'num'}" id="f-${key}" data-field="${name}" value="${value}"
       placeholder="${placeholder}" autocomplete="off" spellcheck="false"
       aria-describedby="${hint ? 'hint-' + key + ' ' : ''}err-${key}">
    ${hint && h`<small id="hint-${key}">${hint}</small>`}
    <span class="error" id="err-${key}"></span>
  </div>`;
}
function placeholder(key) {
  if (key === 'small') return t('small', '小模型');
  if (key === 'large') return t('large', '大模型');
  return key;
}
function rowEditor(row, i, n) {
  const key = row.key;
  const titles = [
    t('Fresh input', '普通输入'),
    t('Cache read', '缓存读取'),
    t('Output', '输出'),
  ];
  const group = t('Model ', '模型 ') + (i + 1);
  return h`<section data-key="${key}" class="surface edit-card" aria-label="${group}">
    <div class="between edit-head"><h2>${group}</h2>
      ${n > 1 && h`<button class="link remove" type="button" data-remove="${key}" aria-label="${t('Remove ', '移除') + group}">${icon('trash', 16)}${t('Remove', '移除')}</button>`}
    </div>
    <div class="pair">
      ${field(key, 'label', t('Model name (optional)', '模型名称（选填）'), row.label, 'text', placeholder(key))}
      <div class="field">
        <label for="f-${key}-basis">${t('How is input reported?', '输入统计口径')}</label>
        <select id="f-${key}-basis" data-field="basis" aria-describedby="err-${key}-basis">
          <option value="inclusive" ${row.basis === 'inclusive' && 'selected'}>${t('Total input, including cache reads', '总输入，包含缓存读取')}</option>
          <option value="fresh" ${row.basis === 'fresh' && 'selected'}>${t('Fresh input, excluding cache reads', '普通输入，不含缓存读取')}</option>
        </select>
        <span class="error" id="err-${key}-basis"></span>
      </div>
    </div>
    <fieldset><legend>${t('Usage on A · tokens', 'A 的原始用量 · Token')}</legend>
      <div class="triple">
        ${field(key, 'input', row.basis === 'inclusive' ? t('Total input', '总输入') : t('Fresh input', '普通输入'), row.input)}
        ${field(key, 'read', t('Cache reads', '缓存读取'), row.read)}
        ${field(key, 'output', t('Output', '输出'), row.output)}
      </div>
      <p class="readout" id="basis-${key}">${basisNote(row)}</p>
    </fieldset>
    <fieldset><legend>${t('Prices · USD per million tokens', '单价 · 美元 / 百万 Token')}</legend>
      ${['A', 'B'].map(
        (plan) => h`<div class="rate-line">
        <span class="rate-badge price-${plan}">${plan}</span>
        <div class="triple">${rateFields.map((k, j) =>
          field(
            key,
            plan + '_' + k,
            h`<span class="sr-only">${plan} </span>${titles[j]}`,
            row[plan + '_' + k],
            'decimal',
          ),
        )}</div>
      </div>`,
      )}
    </fieldset>
    <details class="limits" ${(row.lostAtLeast !== '' || row.lostAtMost !== '') && 'open'}>
      <summary>${t('Known loss limits (optional)', '已知的少命中量上下限（选填）')}</summary>
      <p class="muted">${t(
        'Leave both blank for the full range. If the count is known, enter it twice.',
        '留空表示不额外限制。若已知确切数量，请在两格填入相同的数。',
      )}</p>
      <div class="pair">
        ${field(key, 'lostAtLeast', t('At least', '下限'), row.lostAtLeast, 'numeric', '0')}
        ${field(key, 'lostAtMost', t('At most', '上限'), row.lostAtMost, 'numeric', t('All reads', '全部读取量'))}
      </div>
    </details>
  </section>`;
}
function basisNote(row) {
  const v = integer(row.input),
    cached = integer(row.read);
  if (v === null || cached === null)
    return t('Use whole token counts.', '请使用整数 Token 数。');
  const fresh = BigInt(v) - (row.basis === 'inclusive' ? BigInt(cached) : 0n);
  if (fresh < 0n) return t('Reads exceed inclusive input.', '缓存读取量超过总输入。');
  return t(
    count(fresh) +
      ' fresh + ' +
      count(cached) +
      ' reads = ' +
      count(fresh + BigInt(cached)) +
      ' total input',
    '普通输入 ' +
      count(fresh) +
      ' + 缓存读取 ' +
      count(cached) +
      ' = 总输入 ' +
      count(fresh + BigInt(cached)),
  );
}
function totalNote(draft) {
  const total = readTotal(draft),
    kept = integer(draft.kept);
  if (total === null)
    return t('Complete the cache read counts.', '请先补全各模型的缓存读取量。');
  const first = t(
    'A recorded ' + count(total) + ' cached tokens.',
    'A 共读取 ' + count(total) + ' 个缓存 Token。',
  );
  if (kept === null || BigInt(kept) > total || !total) return first;
  return (
    first +
    t(
      ' B keeps ' + pct(kept, total) + ' and loses ' + count(total - BigInt(kept)) + '.',
      'B 保留 ' + pct(kept, total) + '，少命中 ' + count(total - BigInt(kept)) + ' 个。',
    )
  );
}

export function editor(draft) {
  return h`<section class="hero">
    <div class="between">
      <span class="badge private">${icon('lock', 15)}${t('Local draft', '本地草稿')}</span>
      <button class="link" data-action="import">${icon('upload', 16)}${t('Open saved JSON', '打开已存 JSON')}</button>
    </div>
    <h1>${t('Compare your own quotes', '试算自己的报价')}</h1>
    <p class="intro">${t(
      'Enter aggregate counts for the same text workload. Use A as the baseline. On B, lost cache reads become fresh input. Keep output fixed and assume no new hits.',
      '请填入同一组文本任务的汇总数，以 A 为基准。换到 B 后，原来命中而现在未命中的部分按普通输入收费。假定输出量不变，没有新增命中。',
    )}</p>
  </section>
  <form id="draft" novalidate>
    <div class="editor-layout">
      <div class="stack edit-list">
        <div class="flex wrap-line editor-tools">
          <button class="btn soft" type="button" data-action="sheet" aria-haspopup="dialog">${icon('grid')}${t('Import table', '导入报价表')}</button>
          <button class="btn soft" type="button" data-action="empty">${icon('file')}${t('Start blank', '新建空白试算')}</button>
          <button class="link" type="button" data-action="sample">${icon('undo', 16)}${t('Load example', '载入示例')}</button>
        </div>
        ${jumpToModel(draft.rows.map((row) => [row.key, row.label.trim() || placeholder(row.key)]))}
        ${draft.rows.map((row, i) => rowEditor(row, i, draft.rows.length))}
        <button class="btn dashed full" type="button" id="append" data-action="add" ${draft.rows.length >= 128 && 'disabled'}>${icon('add')}${t('Add model', '添加模型')}</button>
      </div>
      <aside class="editor-side">
        <section class="surface side">
          <h2>${t('Retained by B', 'B 保留的缓存')}</h2>
          <p>${t(
            'Count previously cached tokens still cached on B across all models. A request hit rate cannot supply this count.',
            '合计所有模型原有缓存中，在 B 仍然命中的 Token 数。按请求统计的命中率无法代替这个数。',
          )}</p>
          ${field('', 'kept', t('Retained tokens', '保留的 Token 总数'), draft.kept)}
          <p id="read-total" class="readout">${totalNote(draft)}</p>
          <button type="button" data-action="keep" class="link">${t('Keep all reads', '全部保留')}</button>
          <div id="invalid" role="alert" class="error"></div>
          <button type="submit" class="btn primary full" id="apply">${t('Compare quotes', '计算并对比')}${icon('arrow')}</button>
          <button type="button" class="btn quiet full" data-action="cancel">${t('Discard draft', '放弃草稿')}</button>
        </section>
        <section class="boundary">
          <h3>${icon('lock', 16)} ${t('Stays on this device', '仅在本机处理')}</h3>
          <p>${t(
            'Use aliases and counts only. Leave out prompts, IDs and keys. This page uploads no inputs and saves nothing automatically. Export JSON to keep your work before refreshing.',
            '只填模型别名和汇总数，无需提供提示词、账号或密钥。页面不会上传或自动保存数据。刷新前可导出 JSON 留存。',
          )}</p>
          <p>${t(
            'Only linear USD rates. Excludes cache writes, tools, tiers, credits, taxes and per-request rounding. Changing the input convention converts complete counts automatically.',
            '仅支持线性美元报价，不含缓存写入、工具、阶梯价、抵扣、税费或逐请求取整。切换输入口径时，已填完整的数量会自动换算。',
          )}</p>
        </section>
      </aside>
    </div>
  </form>`;
}

export function showErrors(errors) {
  const panel = id('draft');
  for (const el of panel.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  for (const el of panel.querySelectorAll('.error')) el.textContent = '';
  if (!errors.size) return;
  for (const [key, message] of errors) {
    const f = id('f-' + key);
    f.setAttribute('aria-invalid', 'true');
    const parent = f.closest('details');
    if (parent) parent.open = true;
    id('err-' + key).textContent = message;
  }
  const key = errors.keys().next().value;
  id('invalid').textContent = t(
    'Check ' + errors.size + ' highlighted field' + (errors.size === 1 ? '' : 's') + '.',
    '有 ' + errors.size + ' 处需要修改。',
  );
  id('f-' + key).focus();
}

export function editField(draft, element) {
  const which = element.dataset.field;
  const k = element.closest('[data-key]')?.dataset.key;
  const row = draft.rows.find((r) => r.key === k);
  const key = k ? k + '-' + which : which;
  id('err-' + key).textContent = '';
  id('invalid').textContent = '';
  element.removeAttribute('aria-invalid');
  if (which === 'kept') draft.kept = element.value;
  else if (which === 'basis') {
    if (!changeBasis(row, element.value)) {
      element.value = row.basis;
      showErrors(
        new Map([
          [
            key,
            t(
              'Check input and reads before converting.',
              '请先核对输入和缓存读取量，再切换口径。',
            ),
          ],
        ]),
      );
      return;
    }
    id('f-' + k + '-input').value = row.input;
    document.querySelector('label[for="f-' + k + '-input"]').textContent =
      row.basis === 'inclusive' ? t('Total input', '总输入') : t('Fresh input', '普通输入');
  } else row[which] = element.value;
  if (which === 'label' && id('jump-name-' + k)) {
    const option = id('jump-name-' + k);
    option.textContent = option.index + 1 + ' · ' + (row.label.trim() || placeholder(k));
  }
  if (row) id('basis-' + k).textContent = basisNote(row);
  id('read-total').textContent = totalNote(draft);
}
