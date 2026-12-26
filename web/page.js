import { verifyExample, rejectRequests } from './proof.js';
import { clamp } from '../src/sweep.mjs';
import {
  usingCard,
  center,
  openProject,
  MAX_FILE,
  measured,
  measurementTarget,
} from '../src/project.mjs';
import {
  h,
  id,
  t,
  language,
  fill,
  icon,
  mark,
  repo,
  external,
  say,
  count,
  goTop,
  displayId,
  interval,
} from './ui.js';
import { chart, geometry, track } from './chart.js';
import {
  headline,
  workbench,
  live,
  saySplit,
  decisions,
  explainBound,
  premium,
} from './comparison.js';
import { openMeasurement } from './measurement.js';
import { itemSection, renderDetails, openFees, paper } from './detail.js';
import { inspect, evidencePrompt } from './evidence.js';
import { draftOf, add, validate, integer, readTotal, rowDraft } from './edit-model.js';
import { editor, showErrors, editField } from './editor.js';
import { saveData, download, copyText, modal, exportModal, importModal } from './export.js';
import { sheetModal } from './sheet-modal.js';

const locations = ['compare', 'edit', 'proof'];
let ref, project, x, simulation, edge, draft, observer, lang, page, lastWidth;
let busy = false,
  dirty = false,
  pendingAction = null,
  stage = 'pack';
const expanded = new Set();
const prior = [];

function install(p, point = center(p.axis), endpoint = 'low', retain = false) {
  if (!retain) prior.length = 0;
  project = p;
  x = point;
  edge = endpoint;
  simulation = p.axis.at(x);
  draft = null;
  dirty = false;
  expanded.clear();
}

function routing() {
  const parts = location.hash.slice(1).split('/');
  const locale = ['zh', 'en'].includes(parts[0])
    ? parts[0]
    : navigator.language?.toLowerCase().startsWith('zh')
      ? 'zh'
      : 'en';
  return [locale, locations.includes(parts[1]) ? parts[1] : 'compare'];
}
function route(next = page, locale = lang) {
  const hash = '#' + locale + (next === 'compare' ? '' : '/' + next);
  if (location.hash !== hash) {
    try {
      history.pushState(null, '', hash);
    } catch {
      location.hash = hash;
    }
  }
  draw(true);
}
function chrome() {
  const name = t('API Quote Review', 'API 报价复核');
  const sections = {
    compare: t('Compare', '费用对比'),
    edit: t('Inputs', '用量与单价'),
    proof: t('Evidence', '核验依据'),
  };
  document.title = name + ' · ' + sections[page];
  id('skip').textContent = t('Skip to main content', '跳到主要内容');
  fill(
    id('top'),
    h`<div class="wrap top-inner">
    <button class="brand" data-nav="compare">${mark()}${name}</button>
    <nav aria-label="${t('Workspace', '工作区')}">${locations.map(
      (loc) => h`<button
      data-nav="${loc}" ${loc === page && h`aria-current="page"`}>${sections[loc]}${
        loc === 'edit' && dirty
          ? h`<span class="pending">${t('Draft', '草稿')}</span>`
          : loc === 'proof'
            ? icon('shield', 15)
            : ''
      }</button>`,
    )}
    </nav>
    <div class="top-actions">
      <button class="language" id="lang" data-action="lang" lang="${t('zh-Hans', 'en')}">${icon('globe', 17)}${t('中文', 'EN')}</button>
      ${
        page === 'compare'
          ? h`<button class="btn primary" data-action="save" aria-haspopup="dialog">${icon('download')}${t('Save report', '保存报告')}</button>`
          : h`<button class="btn primary" data-nav="compare">${icon('back', 17)}${t('Compare', '看对比')}</button>`
      }
    </div>
  </div>`,
  );
  fill(
    id('footer'),
    h`<div class="wrap foot-inner">
    <p>${icon('lock', 15)}${t('Local calculation · No uploads or autosave', '本机计算 · 不上传，不自动保存')}</p>
    <div class="flex wrap-line">${external(repo, 'GitHub')}${external(repo + '/blob/main/LICENSE', 'Apache-2.0')} <span>v2.2.0</span></div>
  </div>`,
  );
}

function draw(move = false) {
  if (!ref || busy) return;
  if (id('modal').open) id('modal').close();
  pendingAction = null;
  observer?.disconnect();
  [lang, page] = routing();
  language(lang === 'zh');
  chrome();
  const main = id('main');
  if (page === 'edit') {
    draft ??= draftOf(project);
    fill(main, editor(draft));
  } else if (page === 'proof') {
    fill(main, inspect(ref));
  } else {
    fill(
      main,
      h`<div class="screen">
      ${dirty && h`<div class="case-note"><p>${t('Your edits are still in the draft. Showing the last applied comparison.', '草稿尚未应用。此处显示上次计算结果。')}</p><button class="link" data-nav="edit">${t('Resume editing', '继续编辑')}</button></div>`}
      ${prior.length > 0 && h`<div class="case-note"><p>${lastMeasurement()}</p><button class="link" data-action="undo">${icon('undo', 15)}${t('Undo last limit', '撤销上次条件')}</button></div>`}
      ${headline(project)}${workbench(project, x)}${decisions(project)}
      ${itemSection(project)}${evidencePrompt(project)}
      <div class="end-nav">
        <button class="btn soft" data-action="import">${icon('upload')}${t('Open JSON', '打开 JSON')}</button>
        ${!project.original && h`<button class="btn soft" data-action="reset">${icon('undo')}${t('Restore example', '恢复示例')}</button>`}
        <button class="btn primary" data-action="save" aria-haspopup="dialog">${icon('download')}${t('Save report', '保存报告')}</button>
      </div>
    </div><div id="paper" class="paper"></div>`,
    );
    lastWidth = 0;
    renderSplit();
    if (id('plot') && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (id('plot') && id('plot').clientWidth !== lastWidth) paintGraph();
      });
      observer.observe(id('plot'));
    }
  }
  if (move) goTop();
}

function paintGraph() {
  const plot = id('plot');
  if (!plot) return;
  lastWidth = plot.clientWidth || 620;
  const a = project.axis;
  fill(plot, chart(project, x, lastWidth));
  const g = geometry(a, lastWidth);
  id('track-wrap').style.marginLeft = g.left - 10 + 'px';
  id('track-wrap').style.marginRight = g.width - g.right - 10 + 'px';
}
function renderSplit() {
  const a = project.axis;
  if (id('slider')) {
    const control = track(a, x);
    const slider = id('slider');
    slider.value = control.value;
    slider.setAttribute('aria-valuetext', count(x) + t(' lost tokens', ' 个少命中 Token'));
    slider.style.setProperty(
      '--progress',
      (Number(control.value) * 100) / Number(control.steps) + '%',
    );
    id('exact').value = count(x);
    id('exact').removeAttribute('aria-invalid');
    id('exact-error').textContent = '';
    id('prev').disabled = x === a.left;
    id('next').disabled = x === a.right;
    fill(
      id('glance'),
      h`<b>B  ${interval(simulation.low.bUsd, simulation.high.bUsd)}</b><span>${premium(simulation)}</span>`,
    );
    for (const b of document.querySelectorAll('[data-split]')) {
      b.setAttribute('aria-pressed', String(b.dataset.split === String(x)));
    }
    paintGraph();
  }
  fill(id('scenario'), live(project, x, simulation));
  renderDetails(project, simulation, edge, expanded);
  id('resolved').hidden = true;
  for (const b of document.querySelectorAll('[data-bound]'))
    b.setAttribute('aria-pressed', 'false');
}

function select(value, announce = true) {
  const a = project.axis;
  x = clamp(value, a.left, a.right);
  simulation = a.at(x);
  renderSplit();
  if (announce) say(saySplit(project, x, simulation));
}

function exactInput() {
  const field = id('exact');
  if (!field) return true;
  const value = integer(field.value),
    a = project.axis;
  if (value === null || BigInt(value) < a.left || BigInt(value) > a.right) {
    field.setAttribute('aria-invalid', 'true');
    const bounds = count(a.left) + ' – ' + count(a.right);
    id('exact-error').textContent = t(
      'Enter whole tokens within ' + bounds + '. Esc restores the last value.',
      '请输入 ' + bounds + ' 范围内的整数。按 Esc 可还原。',
    );
    return false;
  }
  if (BigInt(value) !== x || field.value !== count(x) || field.hasAttribute('aria-invalid'))
    select(BigInt(value));
  return true;
}

function confirmAction(title, body, label, fn) {
  pendingAction = fn;
  modal(
    title,
    h`<p>${body}</p><div class="dialog-choices">
    <button class="btn soft" data-action="close" autofocus>${t('Cancel', '取消')}</button>
    <button class="btn primary" data-action="confirm">${label}</button></div>`,
  );
}
function replaceDraft(newDraft, unsaved = true) {
  const replace = () => {
    draft = newDraft;
    dirty = unsaved;
    draw(true);
    id('f-' + draft.rows[0].key + '-label').focus({ preventScroll: true });
  };
  if (dirty)
    confirmAction(
      t('Replace draft?', '替换草稿？'),
      t('This will discard your unapplied edits.', '尚未应用的修改会被丢弃。'),
      t('Replace', '替换'),
      replace,
    );
  else replace();
}
async function loadFile() {
  const input = id('load'),
    file = input.files?.[0],
    err = id('load-error');
  if (!file || file.size > MAX_FILE) {
    err.textContent = t(
      'Select one JSON file up to 1 MiB.',
      '请选择一个不超过 1 MiB 的 JSON 文件。',
    );
    return;
  }
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (!id('modal').open || id('load') !== input || input.files[0] !== file) return;
    const imported = openProject(raw, ref);
    install(imported.project, imported.x, imported.edge);
    route('compare');
    say(t('Recalculated and opened.', '复算成功，已打开。'));
  } catch (e) {
    if (!id('modal').open || id('load') !== input || input.files[0] !== file) return;
    err.textContent =
      e.message === 'Duplicate JSON key'
        ? t(
            'A JSON field appears twice in one object. Keep one value per field and try again. Your current comparison is unchanged.',
            '同一对象里有重复的 JSON 字段。请只保留一份再导入。当前试算已保留。',
          )
        : e.message === 'Saved report differs'
          ? t(
              'The saved results differ from the fresh calculation. The current case is unchanged.',
              '存储结果和重新计算的结果不一致，已保留原试算。',
            )
          : t(
              'Cannot read this case. Use a UTF-8 exported report or a sample input with matching model IDs, token counts and limits. Your current case is unchanged.',
              '无法读取。请使用 UTF-8 编码的导出报告或符合示例格式的用量文件，核对模型、数量和上下限。已保留原试算。',
            );
  }
}

function lastMeasurement() {
  const { p, kind, n, model } = prior.at(-1);
  const label = displayId(p, model);
  const sign = { min: '≥', max: '≤', exact: '=' }[kind];
  return (
    t('Additional assumption · lost on ' + label, '已加入试算条件 · ' + label + '少命中量') +
    ' ' +
    sign +
    ' ' +
    count(n)
  );
}

function applyMeasurement() {
  const field = id('measured-count'),
    kind = id('predicate').value;
  const clean = integer(field.value),
    { model, left, right } = measurementTarget(project, id('measure-model')?.value);
  const n = clean === null ? null : BigInt(clean);
  let problem = '';
  if (n === null || n < left || n > right)
    problem = t('Choose a whole count inside the feasible range.', '请填写可行范围内的整数。');
  else if ((kind === 'min' && n === left) || (kind === 'max' && n === right))
    problem = t(
      'This limit is already implied. Try a tighter limit or the exact count.',
      '此条件已满足。请提供更严格的界限或确切数量。',
    );
  if (problem) {
    field.setAttribute('aria-invalid', 'true');
    id('measure-error').textContent = problem;
    field.focus();
    return;
  }
  const next = measured(project, kind, n, ref, model);
  prior.push({ p: project, x, edge, kind, n, model });
  if (prior.length > 128) prior.shift();
  install(next, center(next.axis), 'low', true);
  draw(true);
  say(lastMeasurement());
}

function submitDraft() {
  const result = validate(draft, ref);
  showErrors(result.errors);
  if (result.errors.size) return;
  install(result.project);
  route('compare');
  say(t('Comparison updated.', '已更新对比结果。'));
}

async function action(key, kind) {
  if (key === 'lang') {
    route(page, lang === 'zh' ? 'en' : 'zh');
    id('lang').focus({ preventScroll: true });
  } else if (key === 'close') id('modal').close();
  else if (key === 'measure' || key === 'use-bound' || key === 'undo') {
    if (dirty) {
      modal(
        t('There are unapplied edits', '还有未应用的草稿'),
        h`<p>${t(
          'Apply or discard the draft before changing limits.',
          '请先应用或放弃草稿，再修改条件。',
        )}</p><button class="btn primary" data-nav="edit">${t('Resume editing', '继续编辑')}</button>`,
      );
    } else if (key === 'undo') {
      const v = prior.pop();
      install(v.p, v.x, v.edge, true);
      draw(true);
      say(t('Previous comparison restored.', '已恢复上一次对比。'));
    } else {
      if (!exactInput()) {
        id('exact').focus();
        return;
      }
      openMeasurement(project, x, kind, modal);
    }
  } else if (key === 'confirm') {
    const fn = pendingAction;
    pendingAction = null;
    id('modal').close();
    fn?.();
  } else if (key === 'jump') {
    const model = id('jump-model').value;
    if (page === 'edit') id('f-' + model + '-label').focus();
    else {
      const button = document.querySelector('[data-row="' + model + '"]');
      if (!expanded.has(model)) button.click();
      button.focus();
    }
  } else if (key === 'sheet') {
    sheetModal(ref, dirty, (result, edit) => {
      if (edit) {
        draft = result.draft;
        dirty = true;
        draw(true);
        id('f-' + draft.rows[0].key + '-label').focus({ preventScroll: true });
      } else {
        install(result.project);
        route('compare');
        say(t('Table checked. Comparison updated.', '报价表已核对，对比已更新。'));
      }
    });
  } else if (key === 'empty') replaceDraft({ kept: '', rows: [rowDraft('model_1')] });
  else if (key === 'sample') replaceDraft(draftOf(usingCard(ref.example, ref)), true);
  else if (key === 'cancel') {
    const cancel = () => {
      draft = null;
      dirty = false;
      route('compare');
    };
    if (dirty)
      confirmAction(
        t('Discard your edits?', '放弃修改？'),
        t('The last applied comparison will remain.', '会保留上一次应用的对比结果。'),
        t('Discard', '放弃'),
        cancel,
      );
    else cancel();
  } else if (key === 'reset') {
    confirmAction(
      t('Restore the example?', '恢复示例？'),
      t(
        'This replaces your current comparison and draft. Save your JSON first to keep this case.',
        '这会替换当前对比和草稿。如需保留，请先保存 JSON。',
      ),
      t('Restore', '恢复'),
      () => {
        install(usingCard(ref.example, ref));
        draw(true);
      },
    );
  } else if (key === 'add') {
    const row = add(draft);
    if (row) {
      dirty = true;
      draw();
      id('f-' + row.key + '-label').focus();
    }
  } else if (key === 'keep') {
    const total = readTotal(draft);
    if (total === null || integer(String(total)) === null) {
      id('invalid').textContent = t(
        'Check cached counts. The total must fit in 24 digits to retain all.',
        '请核对缓存数量，全部保留时合计须在 24 位以内。',
      );
    } else {
      id('f-kept').value = String(total);
      editField(draft, id('f-kept'));
      dirty = true;
    }
  } else if (key === 'save') {
    if (!exactInput()) {
      id('exact').focus();
      return;
    }
    exportModal(project, x, simulation);
  } else if (key === 'copy') await copyText('short');
  else if (key === 'commands') await copyText('commands');
  else if (key === 'pdf') {
    id('modal').close();
    makePaper();
    window.print();
  } else if (key === 'json' || key === 'csv') {
    saveData(project, x, simulation, edge, key);
    id('save-status').textContent = t(
      'Download requested. Check your downloads folder.',
      '已请求下载，请查看浏览器下载记录。',
    );
  } else if (key === 'import') {
    if (dirty)
      confirmAction(
        t('Open another case?', '打开其他试算？'),
        t(
          'A successful import will also replace your draft.',
          '导入成功后会同时替换当前草稿。',
        ),
        t('Choose file', '选择文件'),
        importModal,
      );
    else importModal();
  } else if (key === 'open') await loadFile();
  else if (key === 'pack') download('quotes.v5', ref.bytes, 'application/octet-stream');
  else if (key === 'again') await verify();
  else if (key === 'unit') {
    rejectRequests(ref.example, ref.terms, ref.cards.requests.rule);
    id('unit-status').textContent = t(
      'Rejected. The calculator requires cached input tokens. The reference calculation stayed unchanged.',
      '已拒绝。计算需要缓存输入 Token 数，示例计算结果保持不变。',
    );
  }
}

function makePaper() {
  if (id('paper') && ref) fill(id('paper'), paper(project, x, simulation, edge));
}

function bind() {
  window.addEventListener('beforeprint', makePaper);
  window.addEventListener('hashchange', () => {
    const [locale, loc] = routing();
    if (page !== loc || lang !== locale) draw(true);
  });
  id('skip').addEventListener('click', (e) => {
    e.preventDefault();
    goTop();
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'measurement') applyMeasurement();
    if (e.target.id === 'draft') submitDraft();
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.field && el.tagName !== 'SELECT') {
      editField(draft, el);
      dirty = true;
    } else if (el.id === 'slider') select(track(project.axis, x).read(el.value));
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.field === 'basis') {
      editField(draft, el);
      dirty = true;
    } else if (el.id === 'exact') exactInput();
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.id !== 'exact' && e.target.id !== 'slider') return;
    const isExact = e.target.id === 'exact';
    if (isExact && e.key === 'Enter') {
      e.preventDefault();
      exactInput();
      return;
    }
    if (isExact && e.key === 'Escape') {
      select(x);
      return;
    }
    if (isExact && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const { left, right } = project.axis;
    const stride = (right - left) / 10n || 1n;
    const entered = isExact ? integer(e.target.value) : null;
    const base = entered === null ? x : clamp(BigInt(entered), left, right);
    const keys = {
      ArrowDown: base - 1n,
      ArrowUp: base + 1n,
      ArrowLeft: base - 1n,
      ArrowRight: base + 1n,
      PageDown: base - stride,
      PageUp: base + stride,
      Home: left,
      End: right,
    };
    if (Object.hasOwn(keys, e.key)) {
      e.preventDefault();
      select(keys[e.key]);
    }
  });
  document.addEventListener('click', async (e) => {
    const plot = e.target.closest('#plot');
    if (plot) {
      const box = plot.getBoundingClientRect();
      const g = geometry(project.axis, box.width);
      const fraction = clamp(
        BigInt(Math.round((1000000 * (e.clientX - box.left - g.left)) / (g.right - g.left))),
        0n,
        1000000n,
      );
      const { left, right } = project.axis;
      select(left + ((right - left) * fraction + 500000n) / 1000000n);
      return;
    }
    const b = e.target.closest('button');
    if (!b || busy || b.disabled) return;
    const d = b.dataset;
    if (d.nav === 'compare' && page === 'edit' && dirty) submitDraft();
    else if (d.nav) route(d.nav);
    else if (d.step) select(x + BigInt(d.step));
    else if (d.split) select(BigInt(d.split));
    else if (d.bound) {
      select(BigInt(d.x));
      b.setAttribute('aria-pressed', 'true');
      fill(id('resolved'), explainBound(project, d.bound, x));
      id('resolved').hidden = false;
      say(id('resolved').querySelector('p').textContent);
    } else if (Object.hasOwn(d, 'backMid')) {
      select(center(project.axis));
      id('slider')?.focus();
    } else if (d.edge) {
      edge = d.edge;
      renderDetails(project, simulation, edge, expanded);
      document.querySelector('[data-edge="' + edge + '"]').focus({ preventScroll: true });
    } else if (d.row) {
      const el = id('fees-' + d.row);
      if (expanded.has(d.row)) expanded.delete(d.row);
      else expanded.add(d.row);
      el.hidden = !expanded.has(d.row);
      b.setAttribute('aria-expanded', String(!el.hidden));
      if (!el.hidden) openFees(project, simulation, edge, d.row);
    } else if (d.remove) {
      const row = draft.rows.find((r) => r.key === d.remove);
      confirmAction(
        t('Remove model?', '移除模型？'),
        t('Remove ', '移除 ') +
          (row.label || displayId(project, row.key)) +
          t(
            ' from this draft? Check the retained total afterwards.',
            ' 后，请重新核对保留总量。',
          ),
        t('Remove', '移除'),
        () => {
          draft.rows = draft.rows.filter((r) => r.key !== d.remove);
          dirty = true;
          draw();
          id('append').focus();
        },
      );
    } else if (d.receipt) download(d.receipt + '.receipt.json', ref.cards[d.receipt].raw);
    else if (d.action) {
      try {
        await action(d.action, d.kind);
      } catch {
        const message = t(
          'This device could not complete the action. Try a current desktop browser or the command line.',
          '当前设备未能完成操作。可改用新版桌面浏览器或命令行重试。',
        );
        say(message);
        if (id('save-status')) id('save-status').textContent = message;
        else modal(t('Unable to finish', '操作未完成'), h`<p>${message}</p>`);
      }
    }
  });
}

let source;
async function verify() {
  busy = true;
  const initial = !ref;
  if (!initial) {
    id('main').setAttribute('aria-busy', 'true');
    say(t('Replaying four lookups.', '正在重放四条查询。'));
  }
  try {
    ref = await verifyExample(source, (step) => {
      stage = step;
    });
    if (initial) install(usingCard(ref.example, ref));
    busy = false;
    id('main').removeAttribute('aria-busy');
    draw(!initial);
    if (!initial) say(t('All four lookups match.', '四条查询均已核对一致。'));
  } catch {
    busy = false;
    ref = null;
    observer?.disconnect();
    id('main').removeAttribute('aria-busy');
    id('top').replaceChildren();
    id('footer').replaceChildren();
    fill(
      id('main'),
      h`<section class="loading" role="alert">
      <h1>${t('Reference check incomplete', '未能完成示例核验')}</h1>
      <p>${t('Stopped at ', '停止于 ')}<code>${stage}</code>. ${t(
        'No comparison will be displayed. Open an intact copy in a current browser with Web Crypto, or run the command line checks.',
        '已停止显示费用。请在支持 Web Crypto 的新版浏览器打开完整副本，或使用命令行复核。',
      )}</p>
      <button class="btn primary" data-action="again">${t('Retry', '重试')}</button>
      ${external(repo + '#reproduce', t('Command line', '命令行说明'))}
    </section>`,
    );
  }
}
export function start(fixture) {
  source = fixture;
  language(routing()[0] === 'zh');
  bind();
  return verify();
}
