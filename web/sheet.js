// Plain-text spreadsheet intake for both the CLI and the offline page.
// Keep all numeric cells as text until the editor's exact validators run.
import { MAX_FILE } from '../src/project.mjs';
import { t } from './ui.js';
import { rateKeys, rowDraft, validate } from './edit-model.js';

const columns = {
  model: '模型',
  total_input: '总输入',
  fresh_input: '普通输入',
  cache_read: '缓存读取',
  output: '输出',
  A_fresh: 'A普通输入单价',
  A_read: 'A缓存读取单价',
  A_output: 'A输出单价',
  B_fresh: 'B普通输入单价',
  B_read: 'B缓存读取单价',
  B_output: 'B输出单价',
  loss_min: '少命中下限',
  loss_max: '少命中上限',
};
const headers = Object.keys(columns);
const names = new Map(
  headers.flatMap((name) => [
    [name.toLowerCase(), name],
    [columns[name].toLowerCase(), name],
  ]),
);
const title = (name) => t(name, columns[name]);
export function exampleTable() {
  return (
    [
      headers.map(title).join(','),
      t('Small', '小模型') + ',1200000,,1000000,50000,1,0.20,2,1,0.10,2,,',
      t('Large', '大模型') + ',,200000,1000000,50000,10,1,8,10,0.50,8,,',
    ].join('\r\n') + '\r\n'
  );
}

export function threeModelTable() {
  return [
    headers.map(title).join(','),
    t('Basic', '基础') + ',1000000,,1000000,0,2,1,3,2,1,3,,',
    t('Fast', '快速') + ',1000000,,1000000,0,5,2,7,6,1,7,,',
    t('Long', '长文本') + ',1000000,,1000000,0,8,4,12,7,2,12,,',
    '',
  ].join('\r\n');
}

// Only fixed messages and coordinates may reach the terminal. Never include
// the contents of a cell, an unknown header, a file path or a model alias.
export class SheetProblem extends Error {
  constructor(message, line = 0, column = 0, retained = false) {
    const where = column ? t(' column ' + column, '第 ' + column + ' 列') : '';
    super(
      (line ? t('Row ' + line + where + ' · ', '第 ' + line + ' 行' + where + ' · ') : '') +
        message,
    );
    this.line = line;
    this.column = column;
    this.retained = retained;
  }
}

function fields(line, separator, n) {
  const cells = [];
  const badQuote = () => {
    throw new SheetProblem(
      t('Check quotes. Put each model on one line.', '请检查引号，每个模型独占一行。'),
      n,
      cells.length + 1,
    );
  };
  let i = 0;
  for (;;) {
    if (cells.length >= headers.length)
      throw new SheetProblem(
        t('Too many columns. Use the input template.', '列数过多，请使用输入模板。'),
        n,
      );
    let cell = '';
    if (line[i] === '"') {
      i++;
      for (;;) {
        if (i === line.length) badQuote();
        const ch = line[i++];
        if (ch !== '"') cell += ch;
        else if (line[i] === '"') {
          cell += '"';
          i++;
        } else break;
      }
      if (i < line.length && line[i] !== separator) badQuote();
    } else {
      const end = line.indexOf(separator, i);
      const next = end < 0 ? line.length : end;
      cell = line.slice(i, next);
      if (cell.includes('"')) badQuote();
      i = next;
    }
    cells.push(cell.trim());
    if (i === line.length) return cells;
    i++;
  }
}

export function readSheet(text, retained, reference) {
  if (
    typeof text !== 'string' ||
    text.length > MAX_FILE ||
    new TextEncoder().encode(text).length > MAX_FILE
  )
    throw new SheetProblem(t('Use a table up to 1 MiB.', '表格不能超过 1 MiB。'));
  const raw = text.replace(/^\uFEFF/, '');
  if (!raw.trim())
    throw new SheetProblem(
      t('Paste a header and one row per model.', '请粘贴表头和数据，每个模型一行。'),
    );
  if (/^"?case"?,\s*"?aggregate_decision"?[,]/i.test(raw))
    throw new SheetProblem(
      t(
        'This is a results file. Use the input template or reopen a saved JSON report.',
        '这是结果明细。请使用输入模板，或打开已保存的 JSON 报告。',
      ),
    );
  // Split on physical lines. Limit the number of allocated rows even for
  // files consisting entirely of line breaks. Empty trailing lines are OK.
  let end = raw.length;
  while (end && (raw[end - 1] === '\r' || raw[end - 1] === '\n')) end--;
  const lines = raw.slice(0, end).split(/\r\n?|\n/, 130);
  if (lines.length < 2 || lines.length > 129)
    throw new SheetProblem(
      t('Use a header followed by 1–128 model rows.', '请填写表头及 1 至 128 行模型数据。'),
    );
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const order = [];
  for (const name of fields(lines[0], sep, 1)) {
    const id = names.get(name.toLowerCase());
    if (!id || order.includes(id))
      throw new SheetProblem(
        t(
          'Unknown or repeated header. Check the template.',
          '列名无法识别或有重复，请对照模板修改。',
        ),
        1,
        order.length + 1,
      );
    order.push(id);
  }
  for (const key of ['model', 'cache_read', 'output', ...rateKeys]) {
    if (!order.includes(key))
      throw new SheetProblem(t('Missing column ', '缺少列 ') + title(key), 1);
  }
  const inputError = t(
    'Fill either total_input or fresh_input, never both.',
    '请在「总输入」和「普通输入」中只填一项。',
  );
  if (!order.includes('total_input') && !order.includes('fresh_input'))
    throw new SheetProblem(inputError, 1);
  const rows = lines.slice(1).map((line, index) => {
    const n = index + 2;
    const cells = fields(line, sep, n);
    if (cells.length !== order.length)
      throw new SheetProblem(
        t(
          'Column count differs from the header. Keep empty cells.',
          '列数与表头不一致，请保留空单元格。',
        ),
        n,
      );
    const get = (key) => cells[order.indexOf(key)] || '';
    if (!get('model'))
      throw new SheetProblem(
        t('Give each model a distinct alias.', '请为每个模型填写不同的别名。'),
        n,
        order.indexOf('model') + 1,
      );
    if (Boolean(get('total_input')) === Boolean(get('fresh_input')))
      throw new SheetProblem(inputError, n);
    const row = rowDraft('model_' + (index + 1));
    row.label = get('model');
    row.basis = get('total_input') ? 'inclusive' : 'fresh';
    row.input = get('total_input') || get('fresh_input');
    row.read = get('cache_read');
    row.output = get('output');
    row.lostAtLeast = get('loss_min');
    row.lostAtMost = get('loss_max');
    for (const key of rateKeys) row[key] = get(key);
    return row;
  });
  const draft = { kept: retained, rows };
  const { project, errors } = validate(draft, reference);
  if (errors.size) {
    const [field, msg] = errors.entries().next().value;
    if (field === 'kept')
      throw new SheetProblem(t('Retained tokens · ', '保留的 Token 总数 · ') + msg, 0, 0, true);
    const [key, k] = field.split('-');
    const i = rows.findIndex((r) => r.key === key);
    const col =
      {
        label: 'model',
        input: rows[i].basis === 'inclusive' ? 'total_input' : 'fresh_input',
        read: 'cache_read',
        lostAtLeast: 'loss_min',
        lostAtMost: 'loss_max',
      }[k] ?? k;
    throw new SheetProblem(title(col) + ' · ' + msg, i + 2, order.indexOf(col) + 1);
  }
  return { draft, project };
}
