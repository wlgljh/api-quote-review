import { MAX_FILE } from '../src/project.mjs';
import { h, id, t, icon, count, money, interval, fill, titles } from './ui.js';
import { modal, download } from './export.js';
import { exampleTable, threeModelTable, readSheet, SheetProblem } from './sheet.js';

export function sheetModal(reference, dirty, accept) {
  modal(
    t('Import quotes', '导入报价表'),
    h`<form id="sheet-form" novalidate>
      <p id="sheet-intro">${t(
        'One row per model. Use aggregate tokens and USD per million. Fill either total or fresh input on each row. Do not paste keys or raw logs.',
        '每个模型一行，按百万 Token 填写美元单价。「总输入」和「普通输入」每行只填一项。请勿粘贴密钥或原始日志。',
      )}</p>
      <div class="flex wrap-line sheet-tools">
        <button type="button" class="link" id="sheet-example">${icon('grid', 16)}${t('Try example', '试用示例')}</button>
        <button type="button" class="link" id="sheet-three">${icon('bar', 16)}${t('Three models', '三模型示例')}</button>
        <button type="button" class="link" id="sheet-template">${icon('download', 16)}${t('CSV template', 'CSV 模板')}</button>
        <button type="button" class="link" id="sheet-choose">${icon('upload', 16)}${t('Choose file', '选择文件')}</button>
        <label for="sheet-file" hidden>${t('CSV or TSV', 'CSV 或 TSV 文件')}</label>
        <input hidden type="file" id="sheet-file" accept=".csv,.tsv,text/csv,text/tab-separated-values">
      </div>
      <div class="field">
        <label for="sheet-text">${t('Table including headers', '含表头的报价表')}</label>
        <textarea id="sheet-text" wrap="off" rows="4" autocomplete="off" spellcheck="false"
          aria-describedby="sheet-intro sheet-hint sheet-error"
          placeholder="${t('Paste cells here', '在这里粘贴表格')}"></textarea>
        <small id="sheet-hint">${t('CSV or tab-separated · UTF-8 · Up to 1 MiB and 128 models', 'CSV 或制表符分隔 · UTF-8 · 最多 1 MiB、128 个模型')}</small>
      </div>
      <div class="field">
        <label for="sheet-kept">${t('Cached tokens retained by B across all models', 'B 保留的缓存 Token 总数（所有模型合计）')}</label>
        <input class="num" type="text" inputmode="numeric" autocomplete="off" id="sheet-kept"
          aria-describedby="sheet-error" placeholder="${t('Whole token count', '请输入完整数量')}">
      </div>
      <div class="error" id="sheet-error" role="alert"></div>
      <div role="status" aria-live="polite" aria-atomic="true" tabindex="-1" id="sheet-preview"></div>
      <p id="sheet-warning" class="muted" hidden>${
        dirty
          ? t(
              'Either choice below replaces the current draft. Close to keep your edits.',
              '以下两项操作都会替换尚未应用的草稿。关闭窗口可保留原草稿。',
            )
          : t(
              'Check the preview before using the table. It is separate from the reference receipts.',
              '请先核对预览。示例凭据无法验证导入的用量或单价。',
            )
      }</p>
      <div class="dialog-choices">
        <button class="btn soft" type="button" id="sheet-edit" hidden>${t('Edit rows', '逐行编辑')}</button>
        <button class="btn primary" type="submit" id="sheet-check">${t('Preview costs', '预览费用')}${icon('arrow')}</button>
        <button class="btn primary" type="button" id="sheet-apply" hidden>${t('Use table', '采用试算')}${icon('arrow')}</button>
      </div>
    </form>`,
  );
  const form = id('sheet-form'),
    table = id('sheet-text'),
    kept = id('sheet-kept'),
    file = id('sheet-file'),
    check = id('sheet-check'),
    preview = id('sheet-preview'),
    apply = id('sheet-apply'),
    edit = id('sheet-edit'),
    error = id('sheet-error');

  let checked,
    example = false;
  let read = 0;
  function reset() {
    read++;
    checked = null;
    check.hidden = false;
    check.disabled = false;
    edit.hidden = apply.hidden = id('sheet-warning').hidden = true;
    error.textContent = preview.textContent = '';
    id('sheet-example').hidden = id('sheet-three').hidden = Boolean(
      table.value.trim() || kept.value.trim(),
    );
    table.removeAttribute('aria-invalid');
    kept.removeAttribute('aria-invalid');
  }
  function show() {
    reset();
    try {
      const data = readSheet(table.value, kept.value, reference);
      const report = data.project.axis.report;
      checked = { data, text: table.value, retained: kept.value };
      const n = data.draft.rows.length;
      fill(
        preview,
        h`<strong>${titles()[report.result]}</strong>
        <div>${t(n + (n === 1 ? ' model' : ' models'), n + ' 个模型')} · ${t('Cache reads ', '原缓存读取 ')}${count(report.read)} · ${t('Lost ', '少命中 ')}${count(report.lost)}</div>
        <div class="num">A ${money(report.aUsd)} · B ${interval(report.low.bUsd, report.high.bUsd)}</div>`,
      );
      edit.hidden = apply.hidden = id('sheet-warning').hidden = false;
      check.hidden = true;
      preview.focus();
    } catch (problem) {
      if (!(problem instanceof SheetProblem)) {
        error.textContent = t(
          'Could not calculate. Check the table and try again.',
          '无法试算，请检查表格后重试。',
        );
        return;
      }
      error.textContent = problem.message;
      const field = problem.retained ? kept : table;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      if (field === table && problem.line) {
        const lines = table.value.split('\n', 130);
        const prefix = lines.slice(0, problem.line - 1).join('\n');
        const start = prefix.length + Number(problem.line > 1);
        table.setSelectionRange(start, start + (lines[problem.line - 1] || '').length);
      }
    }
  }
  function finish(toDraft) {
    if (!checked || checked.text !== table.value || checked.retained !== kept.value)
      return show();
    id('modal').close();
    accept(checked.data, toDraft);
  }
  table.oninput = () => {
    if (example) kept.value = '';
    example = false;
    reset();
  };
  kept.oninput = () => {
    example = false;
    reset();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    show();
  };
  id('sheet-template').onclick = () =>
    download('api-quote-template.csv', '\uFEFF' + exampleTable(), 'text/csv;charset=utf-8');
  function previewExample(text, retained) {
    if (table.value.trim() || kept.value.trim()) return;
    table.value = text;
    kept.value = retained;
    example = true;
    show();
  }
  id('sheet-example').onclick = () => previewExample(exampleTable(), '1800000');
  id('sheet-three').onclick = () => previewExample(threeModelTable(), '2000000');
  id('sheet-choose').onclick = () => file.click();
  file.onchange = async () => {
    const source = file.files[0];
    if (!source) return;
    file.value = '';
    reset();
    check.disabled = true;
    const ticket = read;
    const active = () => ticket === read && form.isConnected && id('modal').open;
    try {
      if (source.size > MAX_FILE) throw new Error();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await source.arrayBuffer());
      if (!active()) return;
      table.value = text;
      example = false;
      kept.value = '';
      id('sheet-example').hidden = id('sheet-three').hidden = Boolean(text.trim());
      kept.focus();
    } catch {
      if (active())
        error.textContent = t(
          'File not loaded. Use UTF-8 up to 1 MiB. The input is unchanged.',
          '文件未载入。请选择不超过 1 MiB 的 UTF-8 文件。输入框内容未改变。',
        );
    } finally {
      if (active()) check.disabled = false;
    }
  };
  edit.onclick = () => finish(true);
  apply.onclick = () => finish(false);
  id('sheet-example').focus();
}
