import { t, h, id, icon, fill, say } from './ui.js';
import { summary, breakdown } from './detail.js';
import { exportProject } from '../src/project.mjs';

function quoted(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}
function sheetName(s) {
  // Spreadsheet programs may interpret untrusted model labels as formulas.
  return /^[=+\-@＝＋－＠]/u.test(s.trimStart()) ? "'" + s : s;
}

export function csv(p, x, r, edge) {
  const q = p.axis.report;
  const table = [
    [
      'case',
      'aggregate_decision',
      'total_retained',
      'total_lost',
      'A_usd',
      'B_low_usd',
      'B_high_usd',
      'simulated_model_id',
      'simulated_lost',
      'simulated_B_low_usd',
      'simulated_B_high_usd',
      'shown_endpoint',
      'model_id',
      'label',
      'input_basis',
      'input',
      'read',
      'output',
      'loss_min',
      'loss_max',
      'A_fresh_per_M',
      'A_read_per_M',
      'A_output_per_M',
      'B_fresh_per_M',
      'B_read_per_M',
      'B_output_per_M',
      'lost',
      'retained',
      'fresh_B',
      'model_A_usd',
      'model_B_usd',
      'model_B_minus_A_usd',
    ],
  ];
  for (const { row, v, key, name, terms, gap } of breakdown(p, r[edge])) {
    table.push([
      p.original ? 'fictional' : 'custom',
      q.result,
      q.retained,
      q.lost,
      q.aUsd,
      q.low.bUsd,
      q.high.bUsd,
      p.axis.model,
      String(x),
      r.low.bUsd,
      r.high.bUsd,
      edge,
      key,
      sheetName(name),
      row.basis,
      row.input,
      row.read,
      row.output,
      row.lostAtLeast ?? '0',
      row.lostAtMost ?? row.read,
      ...terms.map((v) => v.ra),
      ...terms.map((v) => v.rb),
      v.lost,
      v.retained,
      v.freshB,
      v.aUsd,
      v.bUsd,
      gap,
    ]);
  }
  return '\uFEFF' + table.map((row) => row.map(quoted).join(',')).join('\r\n') + '\r\n';
}

export function download(name, content, type = 'application/json') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function saveData(p, x, r, edge, kind) {
  if (kind === 'csv') download('api-quote-rows.csv', csv(p, x, r, edge), 'text/csv;charset=utf-8');
  else download('api-quote-review.json', JSON.stringify(exportProject(p, x, edge), null, 2) + '\n');
}
export function modal(title, body) {
  fill(
    id('modal'),
    h`<div class="dialog-inner">
    <div class="between"><h2 id="dialog-title">${title}</h2>
      <button class="icon-button" data-action="close" aria-label="${t('Close', '关闭')}">${icon('close', 22)}</button>
    </div>${body}</div>`,
  );
  if (!id('modal').open) id('modal').showModal();
}
export function exportModal(p, x, r) {
  const options = [
    [
      'json',
      'download',
      t('Save and reopen · JSON', '保存并再次打开 · JSON'),
      t('Inputs, both endpoints and this simulation.', '包含输入、两端的计算明细和当前模拟。'),
    ],
    [
      'pdf',
      'print',
      t('Print or save as PDF', '打印或另存为 PDF'),
      t(
        'A readable report with assumptions and pack identifiers.',
        '包含计价假设和示例包标识的报告。',
      ),
    ],
    [
      'csv',
      'grid',
      t('Download rows · CSV', '下载明细 · CSV'),
      t(
        'One row per model. Import columns as text to preserve precision.',
        '每个模型一行。请将各列作为文本导入以保留精度。',
      ),
    ],
  ];
  modal(
    t('Save report', '保存报告'),
    h`
    <div class="export-options">${options.map(
      ([key, glyph, title, hint]) => h`<button data-action="${key}">
      <span class="tile-icon">${icon(glyph, 20)}</span><span><b>${title}</b><small>${hint}</small></span>${icon('next')}
    </button>`,
    )}</div>
    <details class="copy-section"><summary>${t('Copy a short summary', '复制简短摘要')}</summary>
      <textarea readonly id="short" aria-label="${t('Quote summary', '报价摘要')}" rows="7">${summary(p, x, r)}</textarea>
      <button data-action="copy" class="link">${icon('copy', 16)}${t('Copy summary', '复制摘要')}</button>
    </details>
    <p class="muted">${t(
      'Exports include model names, rates or amounts. Check before sharing.',
      '导出的文件含模型名称、单价或费用，请检查后再分享。',
    )}</p>
    <div id="save-status" role="status"></div>
  `,
  );
}
export function importModal() {
  modal(
    t('Open a local case', '打开本地试算'),
    h`<p>${t(
      'Choose a saved report or an example input for the sample prices. The page will recalculate it before replacing your current case.',
      '请选择已保存的报告，或使用示例单价的输入文件。页面会先复算，成功后再替换当前试算。',
    )}</p>
    <p class="muted">${t(
      'Only JSON up to 1 MiB. Keep API keys, raw logs and invoices out. Save your current work first if you need it.',
      '仅支持不超过 1 MiB 的 JSON。请勿导入密钥、原始日志或账单。如需保留当前工作，请先保存。',
    )}</p>
    <label class="file-label" for="load">${t('JSON file', 'JSON 文件')}</label>
    <input type="file" id="load" accept=".json,application/json">
    <p class="error" role="alert" id="load-error"></p>
    <div class="dialog-choices"><button data-action="close" class="btn soft">${t('Cancel', '取消')}</button>
      <button data-action="open" class="btn primary">${t('Recalculate & open', '复算并打开')}</button></div>`,
  );
}

export async function copyText(key) {
  const el = id(key);
  let message;
  try {
    await navigator.clipboard.writeText(el.value ?? el.textContent);
    message = t('Copied.', '已复制。');
  } catch {
    if (el.select) el.select();
    else {
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    message = t(
      'Text selected. Use your device’s Copy command.',
      '已选中文字，请使用设备的复制命令。',
    );
  }
  if (key === 'short' && id('save-status')) id('save-status').textContent = message;
  else if (id('copy-note')) id('copy-note').textContent = message;
  say(message);
}
