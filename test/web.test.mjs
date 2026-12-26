import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import axe from 'axe-core';
import { parse as parseCSS } from 'css-tree';
import { root, text } from '../tools/local.mjs';

const html = text(join(root, 'docs/index.html'));
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
async function until(test) {
  for (let i = 0; i < 500; i++) {
    if (test()) return;
    await pause();
  }
  assert.fail('Timed out waiting for DOM state');
}

// A local DOM test. No network resources, layout engine or browser required.
async function screen(t, lang = 'en', ok = true) {
  const errors = [],
    blobs = [],
    links = [],
    printed = [];
  const src = ok
    ? html
    : html.replace(
        'fe15ae4540c2700bc0b3dbbaf26b5d25407773e99f9a6cb60882a8c9638fcb8f',
        'missing-pin',
      );
  const dom = new JSDOM(src, {
    url: 'https://local.invalid/#' + lang,
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole().on('jsdomError', (e) => errors.push(e.message)),
    beforeParse(w) {
      Object.assign(w, {
        TextEncoder,
        TextDecoder,
        Uint8Array,
        ArrayBuffer,
        DataView,
        Blob,
        scrollTo() {},
      });
      Object.defineProperty(w.crypto, 'subtle', { value: crypto.subtle });
      w.HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      w.HTMLDialogElement.prototype.close = function () {
        this.open = false;
      };
      w.URL.createObjectURL = (b) => {
        blobs.push(b);
        return 'blob:test';
      };
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () {
        links.push(this.download);
      };
      w.print = () => printed.push(w.document.getElementById('paper').textContent);
    },
  });
  const w = dom.window,
    doc = w.document;
  t.after(() => {
    dom.window.close();
    assert.deepEqual(errors, []);
  });
  const $ = (s) => doc.querySelector(s),
    all = (s) => [...doc.querySelectorAll(s)];
  const click = (s) => {
    assert.ok($(s), s);
    $(s).click();
  };
  const key = (s, key) =>
    $(s).dispatchEvent(
      new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  function change(s, value, type = 'input') {
    assert.ok($(s), s);
    $(s).value = value;
    $(s).dispatchEvent(new w.Event(type, { bubbles: true }));
  }
  await until(() => $('nav') || $('.loading[role="alert"]'));
  assert.equal(Boolean($('nav')), ok);
  return { w, doc, $, all, key, click, change, blobs, links, printed };
}

test('standalone policy pins exactly the executed script with no remote assets or code evaluation', () => {
  const doc = new JSDOM(html).window.document;
  assert.equal(doc.scripts.length, 1);
  const src = doc.scripts[0].textContent;
  const policy = doc.querySelector('meta[http-equiv]').content;
  const expected = createHash('sha256').update(src).digest('base64');
  assert.ok(policy.includes("script-src 'sha256-" + expected + "'"));
  assert.ok(policy.includes("connect-src 'none'"));
  assert.equal(doc.querySelectorAll('[src]').length, 0);
  assert.doesNotMatch(src, /\beval\(|\bFunction\(|\bfetch\(|\blocalStorage\b/);
  const css = doc.querySelector('style').textContent;
  parseCSS(css, {
    onParseError(e) {
      throw e;
    },
  });
  assert.match(css, /@media print/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /url\(\s*['"]?http|@import/i);
  assert.ok(Buffer.byteLength(html) < 300000);
  doc.defaultView.close();
});

test('failed reference verification hides the calculator and shows recovery instructions', async (t) => {
  const { $ } = await screen(t, 'zh', false);
  assert.match($('h1').textContent, /未能完成/);
  assert.equal($('#cost'), null);
  assert.ok($('[data-action="again"]'));
});

test('one-token keyboard changes, boundaries, invalid entries and switching locale preserve exact amounts', async (t) => {
  const { click, key, change, $, doc } = await screen(t);
  assert.equal($('#cost').textContent, '$4.34');
  click('[data-bound="low"]');
  assert.equal($('#cost').textContent, '$3.8999982');
  assert.match($('#delta').textContent, /0\.0000018 less/);
  assert.ok(!$('#resolved').hidden);
  assert.match($('#glance').textContent, /0\.0000018/);
  key('#slider', 'ArrowRight');
  assert.equal($('#cost').textContent, '$3.9000068');
  assert.equal($('#resolved').hidden, true);
  click('#lang');
  assert.equal(doc.documentElement.lang, 'zh-Hans');
  assert.equal($('#exact').value, '48,838');
  assert.match($('#delta').textContent, /0\.0000068/);
  click('#prev');
  assert.equal($('#cost').textContent, '$3.8999982');
  click('[data-row="large"]');
  assert.match($('#fees-large').textContent, /普通输入/);
  key('#slider', 'End');
  assert.equal($('#cost').textContent, '$5.20');
  assert.equal($('#next').disabled, true);
  assert.match($('#fees-large').textContent, /400,000/);
  key('#slider', 'Home');
  assert.equal($('#cost').textContent, '$3.48');
  assert.equal($('#prev').disabled, true);
  change('#exact', '200001', 'change');
  assert.equal($('#exact').getAttribute('aria-invalid'), 'true');
  assert.equal($('#cost').textContent, '$3.48');
  click('[data-action="save"]');
  assert.ok(!$('#modal').open);
  key('#exact', 'Escape');
  change('#exact', '４８，８３７');
  key('#exact', 'Enter');
  assert.equal($('#exact').value, '48,837');
  click('[data-bound="high"]');
  assert.match($('#resolved').textContent, /3\.9000068/);
  click('[data-back-mid]');
  assert.equal($('#exact').value, '100,000');
});

test('draft validation, edits, model changes, cancel and restore act on the intended case', async (t) => {
  const { click, change, $, doc } = await screen(t, 'zh/edit');
  change('#f-small-basis', 'fresh', 'change');
  assert.equal($('#f-small-input').value, '200000');
  change('#f-small-A_read', '-0.5');
  change('#f-kept', '2000001');
  click('#apply');
  assert.equal($('#f-small-A_read').getAttribute('aria-invalid'), 'true');
  assert.equal(doc.activeElement.id, 'f-small-A_read');
  assert.match($('#err-kept').textContent, /2,000,000/);
  change('#f-small-A_read', '0.20');
  change('#f-kept', '1800000');
  change('#f-large-label', '<b>test</b>&"');
  change('#f-large-lostAtLeast', '48838');
  click('[data-nav="proof"]');
  click('[data-nav="edit"]');
  assert.equal($('#f-large-label').value, '<b>test</b>&"');
  click('#apply');
  assert.match($('h1').textContent, /报价 A 都更便宜/);
  assert.match($('#knob-label').textContent, /<b>test/);
  assert.equal($('#knob-label b'), null);
  click('[data-nav="edit"]');
  click('#append');
  assert.ok($('#f-model_3-read'));
  click('[data-remove="model_3"]');
  click('[data-action="confirm"]');
  assert.equal($('#f-model_3-read'), null);
  click('[data-action="keep"]');
  assert.equal($('#f-kept').value, '2000000');
  click('[data-action="cancel"]');
  click('[data-action="confirm"]');
  assert.match($('h1').textContent, /报价 A 都更便宜/);
  click('[data-action="reset"]');
  click('[data-action="confirm"]');
  assert.equal($('#cost').textContent, '$4.34');
});

test('measured counts narrow the entire range, undo restores the original selection', async (t) => {
  const { click, change, $ } = await screen(t);
  click('[data-bound="low"]');
  click('[data-action="use-bound"]');
  assert.equal($('#predicate').value, 'max');
  assert.equal($('#measured-count').value, '48,837');
  change('#measured-count', '200000');
  click('#use-measurement');
  assert.match($('#measure-error').textContent, /already implied/);
  change('#measured-count', '48,837');
  click('#use-measurement');
  assert.match($('h1').textContent, /B costs less in every split/);
  assert.match($('.intro').textContent, /3\.8999982/);
  click('[data-action="undo"]');
  assert.equal($('#exact').value, '48,837');
  click('[data-action="measure"]');
  change('#measured-count', '200,001');
  click('#use-measurement');
  assert.match($('#measure-error').textContent, /feasible/);
  change('#measured-count', '48,838');
  click('#use-measurement');
  assert.match($('h1').textContent, /A costs less/);
  assert.equal($('#slider'), null);
  assert.equal($('#cost').textContent, '$3.9000068');
  click('[data-action="undo"]');
  assert.equal($('#exact').value, '48,837');
});

test('a third model displays a band and two valid conditional witnesses', async (t) => {
  const { click, change, $ } = await screen(t, 'en/edit');
  click('#append');
  for (const [field, value] of Object.entries({
    label: 'Third',
    input: '100000',
    read: '100000',
    output: '0',
    A_fresh: '3',
    A_read: '1',
    A_output: '1',
    B_fresh: '4',
    B_read: '1',
    B_output: '1',
  }))
    change('#f-model_3-' + field, value);
  change('#f-kept', '1900000');
  click('#apply');
  assert.ok($('.band-note'));
  const first = $('.cost-table tfoot').textContent;
  click('[data-edge="high"]');
  const last = $('.cost-table tfoot').textContent;
  assert.notEqual(first, last);
  assert.match($('#cost').textContent, / to /);
  assert.equal($('[data-edge="high"]').getAttribute('aria-pressed'), 'true');
  assert.equal($('[data-edge="low"]').getAttribute('aria-pressed'), 'false');
});

test('a blank one-model project can be priced, exported and opened without a network', async (t) => {
  const { click, change, $, blobs, links, printed } = await screen(t, 'en/edit');
  click('[data-action="empty"]');
  for (const [field, v] of Object.entries({
    input: '1000000',
    read: '0',
    output: '0',
    A_fresh: '1',
    A_read: '0',
    A_output: '2',
    B_fresh: '1.5',
    B_read: '0',
    B_output: '2',
  }))
    change('#f-model_1-' + field, v);
  change('#f-kept', '0');
  click('#apply');
  assert.equal($('#slider'), null);
  assert.equal($('#cost').textContent, '$1.50');
  click('[data-action="save"]');
  click('[data-action="json"]');
  click('[data-action="csv"]');
  click('[data-action="pdf"]');
  assert.deepEqual(links, ['api-quote-review.json', 'api-quote-rows.csv']);
  assert.match(printed[0], /Custom inputs/);
  assert.match(printed[0], /stateRoot/);
  assert.match(await blobs[1].text(), /1\.50/);
  const saved = await blobs[0].text();
  click('[data-action="reset"]');
  click('[data-action="confirm"]');
  click('[data-action="import"]');
  const files = [new Blob([saved.replace('"1.50"', '"20.00"')])];
  Object.defineProperty($('#load'), 'files', { value: files });
  click('[data-action="open"]');
  await until(() => $('#load-error')?.textContent);
  assert.equal($('#cost').textContent, '$4.34');
  files[0] = blobs[0];
  click('[data-action="open"]');
  await until(() => !$('#modal').open);
  assert.equal($('#cost').textContent, '$1.50');
});

test('the evidence view exposes the exact pack bytes and the deliberately excluded unit', async (t) => {
  const { click, $, all, links, blobs } = await screen(t, 'en/proof');
  assert.equal(all('[data-receipt]').length, 4);
  click('[data-action="unit"]');
  assert.match($('#unit-status').textContent, /Rejected/);
  click('[data-action="pack"]');
  click('[data-receipt="requests"]');
  assert.deepEqual(links, ['quotes.v5', 'requests.receipt.json']);
  assert.equal(blobs[0].size, 8113);
  assert.equal(await blobs[1].text(), text(join(root, 'evidence/requests.receipt.json')));
  click('[data-action="again"]');
  await until(() => !$('main').hasAttribute('aria-busy'));
  assert.ok($('#unit-status'));
  assert.equal($('#unit-status').textContent, '');
});

test('Chinese table errors select the bad row and closing leaves the existing draft untouched', async (t) => {
  const { click, change, $, doc, blobs, links } = await screen(t, 'zh/edit');
  change('#f-small-input', '1480000');
  click('[data-action="sheet"]');
  click('#sheet-template');
  assert.deepEqual(links, ['api-quote-template.csv']);
  const template = await blobs[0].text();
  assert.match(template, /^模型,总输入/);
  change('#sheet-text', template.replace('大模型,,200000', '大模型,,oops'));
  change('#sheet-kept', '1800000');
  click('#sheet-check');
  assert.equal(doc.activeElement, $('#sheet-text'));
  assert.match($('#sheet-error').textContent, /第 3 行第 3 列/);
  const table = $('#sheet-text');
  assert.match(table.value.slice(table.selectionStart, table.selectionEnd), /^大模型/);
  assert.equal($('#sheet-apply').hidden, true);
  change('#sheet-text', template);
  change('#sheet-kept', '90%');
  click('#sheet-check');
  assert.equal(doc.activeElement, $('#sheet-kept'));
  assert.match($('#sheet-error').textContent, /保留/);
  change('#sheet-kept', '1800000');
  click('#sheet-check');
  assert.match($('#sheet-preview').textContent, /3\.48 至 \$5\.20/);
  assert.match($('#sheet-warning').textContent, /草稿/);
  click('#modal [data-action="close"]');
  assert.equal($('#f-small-input').value, '1480000');
  assert.equal($('#modal').open, false);
});

test('preview never silently follows a changed table, both the editor and direct comparison work', async (t) => {
  const { click, change, $, blobs } = await screen(t, 'en/edit');
  click('[data-action="sheet"]');
  click('#sheet-example');
  assert.match($('#sheet-preview').textContent, /2 models/);
  const template = $('#sheet-text').value;
  change('#sheet-text', template.replaceAll(',', '\t'));
  assert.equal($('#sheet-kept').value, '');
  assert.equal($('#sheet-preview').textContent, '');
  assert.equal($('#sheet-apply').hidden, true);
  change('#sheet-kept', '1800000');
  click('#sheet-check');
  $('#sheet-kept').value = '2000000';
  click('#sheet-apply');
  assert.equal($('#modal').open, true);
  assert.match($('#sheet-preview').textContent, /B costs less/);
  click('#sheet-edit');
  assert.equal($('#f-model_1-basis').value, 'inclusive');
  assert.equal($('#f-model_2-basis').value, 'fresh');
  assert.equal($('#f-kept').value, '2000000');
  click('#apply');
  assert.equal($('#cost').textContent, '$3.30');
  click('nav [data-nav="edit"]');
  click('[data-action="sheet"]');
  click('#sheet-example');
  click('#sheet-apply');
  assert.equal($('#modal').open, false);
  assert.equal($('#cost').textContent, '$4.34');
  click('[data-split="48838"]');
  assert.equal($('#cost').textContent, '$3.9000068');
  click('[data-action="save"]');
  click('[data-action="json"]');
  const saved = JSON.parse(await blobs[0].text());
  assert.equal(saved.simulation.lost, '48838');
  assert.equal(saved.labels.model_2, 'Large');
  assert.equal(saved.input.retained, '1800000');
});

test('stale reads, invalid UTF-8 or closing the file picker cannot replace later work', async (t) => {
  const { click, change, $, w } = await screen(t, 'en/edit');
  click('[data-action="sheet"]');
  const files = [];
  Object.defineProperty($('#sheet-file'), 'files', { value: files });
  const load = (blob) => {
    files[0] = blob;
    $('#sheet-file').dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const good = new Blob([text(join(root, 'examples/quotes.csv'))]);
  load(good);
  await until(() => $('#sheet-text').value.includes('Small'));
  change('#sheet-kept', '1800000');
  click('#sheet-check');
  assert.match($('#sheet-preview').textContent, /3\.48/);
  load(new Blob([new Uint8Array([0xff, 0xfe, 65, 0])]));
  await until(() => $('#sheet-error').textContent.includes('UTF-8'));
  assert.equal($('#sheet-preview').textContent, '');
  assert.equal($('#sheet-apply').hidden, true);
  assert.match($('#sheet-text').value, /Small/);
  let complete;
  load({
    size: 32,
    arrayBuffer: () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  });
  assert.equal($('#sheet-check').disabled, true);
  change('#sheet-text', 'later');
  complete(await good.arrayBuffer());
  await pause();
  assert.equal($('#sheet-text').value, 'later');
  load({
    size: 32,
    arrayBuffer: () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  });
  click('#modal [data-action="close"]');
  click('[data-action="sheet"]');
  complete(await good.arrayBuffer());
  await pause();
  assert.equal($('#sheet-text').value, '');
  assert.equal($('#sheet-kept').value, '');
});

test('incremental row updates match full renders, including both endpoints and open charges', async (t) => {
  const { $, click, change, all } = await screen(t, 'en/edit');
  click('[data-action="sheet"]');
  const header =
    'model,total_input,cache_read,output,A_fresh,A_read,A_output,B_fresh,B_read,B_output';
  const rows = Array.from({ length: 17 }, (_, i) =>
    ['Model ' + i, 1000000, 1000000, 50000, 1, 0.2, 2, (i + 1) / 100, 0.1, 2].join(','),
  );
  change('#sheet-text', [header, ...rows].join('\n'));
  change('#sheet-kept', '16000000');
  click('#sheet-check');
  click('#sheet-apply');
  for (const i of [1, 4, 15, 16, 17]) click('[data-row="model_' + i + '"]');
  const state = () => ({
    costs: all('.cost-table tr:not(.fee-line)').map((r) =>
      Array.from(r.cells, (c) => c.textContent.trim()),
    ),
    fees: all('.fee-line:not([hidden])').map((r) => r.textContent.trim()),
    choices: $('#allocations').hidden,
    edge: $('[data-edge][aria-pressed=true]').dataset.edge,
  });
  for (const [count, edge] of [
    ['0', 'high'],
    ['1', 'low'],
    ['48838', 'high'],
    ['999999', 'low'],
    ['1000000', null],
    ['2', 'high'],
  ]) {
    const node = $('[data-row="model_17"]');
    change('#exact', count, 'change');
    assert.equal($('#allocations').hidden, !edge);
    if (edge) click('[data-edge="' + edge + '"]');
    assert.equal(node, $('[data-row="model_17"]'));
    const before = state();
    assert.equal(before.fees.length, 5);
    click('nav [data-nav="proof"]');
    click('nav [data-nav="compare"]');
    assert.notEqual(node, $('[data-row="model_17"]'));
    assert.deepEqual(state(), before);
  }
  click('[data-row="model_17"]');
  change('#exact', '12345', 'change');
  click('[data-row="model_17"]');
  assert.match($('#fees-model_17').textContent, /987,655/);
});

test('a long table offers an explicit keyboard jump to a named input and its charges', async (t) => {
  const { click, change, $, doc } = await screen(t, 'zh/edit');
  assert.equal($('#jump-model'), null);
  click('[data-action="sheet"]');
  const header =
    'model,total_input,cache_read,output,A_fresh,A_read,A_output,B_fresh,B_read,B_output';
  const rows = Array.from({ length: 8 }, (_, i) =>
    ['测试' + i, 1000000, 1000000, 50000, 1, 0.2, 2, (i + 1) / 100, 0.1, 2].join(','),
  );
  change('#sheet-text', [header, ...rows].join('\n'));
  change('#sheet-kept', '3500000');
  click('#sheet-check');
  click('#sheet-edit');
  change('#jump-model', 'model_8', 'change');
  click('[data-action="jump"]');
  assert.equal(doc.activeElement, $('#f-model_8-label'));
  change('#f-model_8-label', '新版 <b>试算</b>');
  assert.equal($('#jump-name-model_8').textContent, '8 · 新版 <b>试算</b>');
  assert.equal($('#jump-name-model_8 b'), null);
  click('#apply');
  change('#jump-model', 'model_8', 'change');
  for (let i = 0; i < 2; i++) {
    click('[data-action="jump"]');
    assert.equal(doc.activeElement, $('[data-row="model_8"]'));
    assert.equal($('#fees-model_8').hidden, false);
    assert.match($('#fees-model_8').textContent, /新版 <b>试算/);
  }
});

for (const locale of ['zh', 'en'])
  test(locale + ' landmarks, accessible names and axe DOM checks', async (t) => {
    const { click, w, doc, all } = await screen(t, locale);
    w.eval(axe.source);
    for (const page of ['compare', 'edit', 'sheet', 'proof', 'save']) {
      if (page === 'sheet') {
        click('[data-action="sheet"]');
        click('#sheet-example');
      } else if (page === 'save') {
        click('[data-nav="compare"]');
        click('[data-action="save"]');
      } else click('[data-nav="' + page + '"]');
      const ids = all('[id]').map((el) => el.id);
      assert.equal(ids.length, new Set(ids).size);
      assert.equal(all('[aria-expanded=""],[aria-pressed=""]').length, 0);
      for (const el of all('input:not([type=range]),select')) assert.ok(el.labels.length);
      const results = await w.axe.run(doc, { rules: { 'color-contrast': { enabled: false } } });
      assert.deepEqual(
        Array.from(results.violations, (v) => v.id),
        [],
      );
    }
  });

for (const locale of ['zh', 'en'])
  test(
    locale + ' measure a different row from the chart, switch, undo and print',
    async (t) => {
      const { click, change, $, all, doc, w, printed, blobs } = await screen(
        t,
        locale + '/edit',
      );
      const zh = locale === 'zh';
      const first = zh ? '基础' : 'Basic',
        third = zh ? '长文本' : 'Long';
      click('[data-action="sheet"]');
      click('#sheet-three');
      assert.match($('#sheet-preview').textContent, /5\.00.*9\.00/);
      assert.equal($('#sheet-kept').value, '2000000');
      assert.ok($('#sheet-three').hidden && $('#sheet-example').hidden);
      click('#sheet-apply');
      assert.ok($('#ask-title').textContent.includes(first));
      assert.ok($('.answer-axis').textContent.includes(third));
      assert.match($('.ask-content').textContent, /4\.00/);
      assert.match($('#knob-label').textContent, new RegExp(third));
      click('[data-action="save"]');
      assert.ok($('#short').value.includes(first));
      click('[data-action="pdf"]');
      assert.ok(printed[0].includes(first));
      assert.match(printed[0], /4\.00/);
      click('[data-bound="high"]');
      click('[data-action="use-bound"]');
      assert.equal($('#predicate').value, 'min');
      assert.equal($('#measure-model').value, 'model_3');
      assert.equal($('#measured-count').value, '500,001');
      assert.match($('#measure-gain').textContent, /4\.00/);
      change('#measure-model', 'model_1', 'change');
      assert.equal($('#predicate').value, 'exact');
      assert.equal($('#measured-count').value, '');
      assert.equal($('#measure-prefill').hidden, true);
      click('#use-measurement');
      assert.equal($('#measured-count').getAttribute('aria-invalid'), 'true');
      change('#measure-model', 'model_2', 'change');
      assert.equal($('#measure-error').textContent, '');
      assert.ok(!$('#measured-count').hasAttribute('aria-invalid'));
      click('#modal [data-action="close"]');
      click('[data-action="measure"]');
      assert.equal(doc.activeElement, $('#measure-model'));
      assert.equal($('#measure-model').value, 'model_1');
      assert.equal($('#measured-count').value, '');
      assert.equal(all('#measure-model option').length, 3);
      for (const f of all('#measurement input,#measurement select')) assert.ok(f.labels.length);
      w.eval(axe.source);
      const a11y = await w.axe.run(doc, { rules: { 'color-contrast': { enabled: false } } });
      assert.deepEqual(
        Array.from(a11y.violations, (v) => v.id),
        [],
      );
      change('#measured-count', '600,000');
      click('#use-measurement');
      assert.equal($('#modal').open, false);
      assert.match($('.intro').textContent, /6\.60/);
      assert.ok($('.case-note').textContent.includes(first));
      assert.match($('.case-note').textContent, /600,000/);
      assert.equal($('[data-action="measure"]'), null);
      click('[data-action="save"]');
      click('[data-action="json"]');
      const saved = JSON.parse(await blobs.at(-1).text());
      assert.equal(saved.input.rows[0].lostAtLeast, '600000');
      assert.equal(saved.input.rows[0].lostAtMost, '600000');
      assert.equal(saved.input.rows[2].lostAtLeast, undefined);
      click('#modal [data-action="close"]');
      click('[data-action="undo"]');
      assert.equal($('#exact').value, '500,001');
      assert.ok($('#ask-title').textContent.includes(first));
      assert.match($('.intro').textContent, /5\.00.*9\.00/);
      click('[data-action="measure"]');
      change('#measure-model', 'model_3', 'change');
      change('#measured-count', '0');
      click('#use-measurement');
      assert.match($('.intro').textContent, /5\.00.*9\.00/);
      assert.ok($('.case-note').textContent.includes(third));
    },
  );

test('a table with bounds gives each selector its own feasible interval, including a partial gain', async (t) => {
  const { click, change, $ } = await screen(t, 'en/edit');
  click('[data-action="sheet"]');
  const header =
    'model,total_input,cache_read,output,A_fresh,A_read,A_output,B_fresh,B_read,B_output,loss_min,loss_max';
  const body = [
    'Narrow,10,10,0,4,2,1,1,0,1,2,5',
    'Middle,10,10,0,4,2,1,4,0,1,0,10',
    'Wide,10,10,0,4,2,1,10,0,1,1,8',
  ];
  change('#sheet-text', [header, ...body].join('\n'));
  change('#sheet-kept', '20');
  click('#sheet-check');
  click('#sheet-apply');
  assert.match($('#ask-title').textContent, /Wide/);
  assert.match($('.ask .muted').textContent, /at most/);
  click('[data-action="measure"]');
  assert.equal($('#measure-model').value, 'model_3');
  assert.match($('#measure-info').textContent, /1 – 8/);
  change('#measure-model', 'model_1', 'change');
  assert.match($('#measure-info').textContent, /2 – 5/);
  change('#measured-count', '1');
  click('#use-measurement');
  assert.ok($('#measure-error').textContent);
  change('#measured-count', '3');
  change('#predicate', 'min', 'change');
  click('#use-measurement');
  assert.match($('.case-note').textContent, /Narrow.*≥ 3/);
  click('[data-action="measure"]');
  change('#measure-model', 'model_1', 'change');
  assert.match($('#measure-info').textContent, /3 – 5/);
});

test('JSON import explains duplicate fields, refuses malformed UTF-8 and retains the comparison', async (t) => {
  const { click, $ } = await screen(t, 'zh');
  const raw = text(join(root, 'examples/aggregate.json'));
  const files = [new Blob([raw.replace('"retained"', '"retained":"0","retained"')])];
  click('[data-action="import"]');
  Object.defineProperty($('#load'), 'files', { value: files });
  click('[data-action="open"]');
  await until(() => $('#load-error').textContent.includes('重复'));
  assert.equal($('#cost').textContent, '$4.34');
  files[0] = new Blob([new Uint8Array([0x80]), raw]);
  click('[data-action="open"]');
  await until(() => $('#load-error').textContent.includes('UTF-8'));
  assert.equal($('#cost').textContent, '$4.34');
  files[0] = new Blob([raw]);
  click('[data-action="open"]');
  await until(() => !$('#modal').open);
  assert.equal($('#cost').textContent, '$4.34');
});

test('measuring the cheaper row can settle the original comparison without a manual subtraction', async (t) => {
  const { click, change, $, doc } = await screen(t, 'en');
  click('[data-action="measure"]');
  assert.equal(doc.activeElement, $('#measured-count'));
  assert.equal($('#measured-count').value, '');
  assert.equal($('#measure-model').value, 'large');
  change('#measure-model', 'small', 'change');
  change('#predicate', 'min', 'change');
  change('#measured-count', '151,163');
  click('#use-measurement');
  assert.match($('h1').textContent, /B costs less/);
  assert.match($('.case-note').textContent, /Small.*151,163/);
  click('[data-action="undo"]');
  click('[data-bound="high"]');
  click('[data-action="use-bound"]');
  assert.equal($('#measure-model').value, 'large');
  assert.equal($('#measured-count').value, '48,838');
  change('#predicate', 'max', 'change');
  assert.equal($('#measured-count').value, '');
});

for (const locale of ['en', 'zh']) {
  test(
    locale +
      ' retained reading previews both adjacent winners, flips the inequality on switch and applies only on submit',
    async (t) => {
      const { click, change, $, all, doc, w, blobs } = await screen(t, locale);
      const original = $('h1').textContent;
      const preview = () => $('#measure-preview');
      const bands = () =>
        all('.reading-band').map((b) => [
          b.querySelector('span').textContent,
          b.dataset.result,
        ]);
      click('[data-action="measure"]');
      change('#measure-counter', 'retained', 'change');
      assert.match($('#measure-info').textContent, /800,000 – 1,000,000/);
      assert.match($('#measure-info').textContent, /1,000,000/);
      assert.deepEqual(bands(), [
        ['800,000 – 951,162', 'A_CHEAPER'],
        ['951,163 – 1,000,000', 'B_CHEAPER'],
      ]);
      assert.equal(preview().dataset.result, undefined);
      change('#predicate', 'min', 'change');
      change('#measured-count', '９５１，１６３');
      assert.equal(preview().dataset.result, 'B_CHEAPER');
      assert.match(preview().textContent, /≥ 951,163.*≤ 48,837/);
      assert.match(preview().textContent, /3\.48.*3\.8999982/);
      change('#measure-counter', 'lost', 'change');
      assert.equal($('#measured-count').value, '48,837');
      assert.equal($('#predicate').value, 'max');
      assert.equal(preview().dataset.result, 'B_CHEAPER');
      change('#measure-counter', 'retained', 'change');
      assert.equal($('#measured-count').value, '951,163');
      assert.equal($('#predicate').value, 'min');
      change('#measured-count', '951,162');
      assert.equal(preview().dataset.result, 'NEED_SPLIT');
      change('#predicate', 'max', 'change');
      assert.equal(preview().dataset.result, 'A_CHEAPER');
      assert.match(preview().textContent, /3\.9000068.*5\.20/);
      assert.equal($('h1').textContent, original);
      assert.equal($('.case-note'), null);
      click('#modal [data-action="close"]');
      assert.equal($('h1').textContent, original);
      click('[data-bound="low"]');
      click('[data-action="use-bound"]');
      change('#measure-counter', 'retained', 'change');
      assert.equal($('#measure-prefill').hidden, false);
      assert.equal($('#measured-count').value, '951,163');
      assert.equal($('#predicate').value, 'min');
      change('#measured-count', '951163');
      assert.equal($('#measure-prefill').hidden, true);
      $('#reading-detail').open = true;
      w.eval(axe.source);
      const a11y = await w.axe.run(doc, { rules: { 'color-contrast': { enabled: false } } });
      assert.deepEqual(
        [...a11y.violations].map((v) => [v.id, v.nodes.map((n) => n.target).join(' ')]),
        [],
      );
      click('#use-measurement');
      assert.match($('.case-note').textContent, /≥ 951,163.*≤ 48,837/);
      assert.match($('.intro').textContent, /3\.8999982/);
      click('[data-action="save"]');
      click('[data-action="json"]');
      const exported = JSON.parse(await blobs.at(-1).text());
      assert.equal(exported.report.result, 'B_CHEAPER');
      assert.equal(exported.input.rows.find((r) => r.model === 'large').lostAtMost, '48837');
      assert.equal(exported.input.retained, '1800000');
      click('#modal [data-action="close"]');
      click('[data-action="undo"]');
      assert.equal($('h1').textContent, original);
    },
  );
}

test('retention bands follow the selected row, not the chart or its thresholds', async (t) => {
  const { click, change, $, all } = await screen(t, 'en/edit');
  click('[data-action="sheet"]');
  click('#sheet-three');
  click('#sheet-apply');
  click('[data-action="measure"]');
  change('#measure-counter', 'retained', 'change');
  const list = () => all('.reading-band').map((b) => b.dataset.result);
  const answer = () => $('#measure-preview').dataset.result;
  assert.deepEqual(list(), ['B_CHEAPER', 'TIE', 'A_CHEAPER']);
  assert.equal(all('.reading-band')[1].querySelector('span').textContent, '500,000');
  for (const [n, result] of [
    ['499999', 'B_CHEAPER'],
    ['500000', 'TIE'],
    ['500001', 'A_CHEAPER'],
  ]) {
    change('#measured-count', n);
    assert.equal(answer(), result);
  }
  change('#measure-model', 'model_3', 'change');
  assert.equal($('#measured-count').value, '');
  assert.equal(answer(), undefined);
  assert.deepEqual(list(), ['A_CHEAPER', 'NEED_SPLIT']);
  change('#measured-count', '400000');
  assert.equal(answer(), 'A_CHEAPER');
  change('#measure-model', 'model_1', 'change');
  assert.equal($('#measure-counter').value, 'retained');
  assert.deepEqual(list(), ['B_CHEAPER', 'TIE', 'A_CHEAPER']);
  change('#measured-count', '400000');
  assert.equal(answer(), 'B_CHEAPER');
  click('#use-measurement');
  assert.match($('.intro').textContent, /6\.60/);
  assert.match($('.case-note').textContent, /Basic.*400,000.*600,000/);
});

test('neither an invalid counter nor an implied bound can reuse a stale preview', async (t) => {
  const { click, change, $, doc } = await screen(t);
  click('[data-action="measure"]');
  change('#measure-counter', 'retained', 'change');
  change('#measured-count', '951163');
  assert.equal($('#measure-preview').dataset.result, 'B_CHEAPER');
  for (const invalid of ['95%', '951,163.1', '95116,3', '799999', '1000001', '-1']) {
    change('#measured-count', invalid);
    assert.equal($('#measure-preview').dataset.result, undefined);
    assert.ok(!$('.reading-price'));
    click('#use-measurement');
    assert.equal(doc.activeElement, $('#measured-count'));
    assert.ok($('#measure-preview').hidden);
    assert.equal($('#measured-count').getAttribute('aria-invalid'), 'true');
    assert.match($('#measure-error').textContent, /feasible/);
    assert.equal($('.case-note'), null);
  }
  change('#measured-count', '800000');
  change('#predicate', 'min', 'change');
  click('#use-measurement');
  assert.match($('#measure-error').textContent, /already implied/);
  change('#predicate', 'max', 'change');
  assert.equal($('#measure-preview').hidden, false);
  assert.equal($('#measure-preview').dataset.result, 'A_CHEAPER');
  change('#measured-count', '1000000');
  click('#use-measurement');
  assert.match($('#measure-error').textContent, /already implied/);
  change('#predicate', 'exact', 'change');
  click('#use-measurement');
  assert.match($('h1').textContent, /B costs less/);
  assert.match($('.case-note').textContent, /1,000,000.*= 0/);
});

test('the retained link starts a verified fictional preview without applying a condition or reading a value from the URL', async (t) => {
  for (const locale of ['en', 'zh']) {
    const { click, change, $, doc } = await screen(t, locale + '/retained');
    assert.equal($('#modal').open, true);
    assert.equal(doc.activeElement, $('#measure-counter'));
    assert.equal($('#measure-counter').value, 'retained');
    assert.equal($('#predicate').value, 'min');
    assert.equal($('#reading-detail').open, true);
    assert.equal($('#measured-count').value, '951,163');
    assert.equal($('#measure-preview').dataset.result, 'B_CHEAPER');
    assert.match($('#measure-prefill').textContent, /Fictional|虚构/);
    for (const [pred, n, result] of [
      ['min', '951,162', 'NEED_SPLIT'],
      ['exact', '951,162', 'A_CHEAPER'],
      ['min', '951,163', 'B_CHEAPER'],
    ]) {
      click('#reading-next');
      assert.equal($('#predicate').value, pred);
      assert.equal($('#measured-count').value, n);
      assert.equal($('#measure-preview').dataset.result, result);
      assert.equal($('.case-note'), null);
    }
    change('#measured-count', '951162');
    assert.equal($('#measure-preview').dataset.result, 'NEED_SPLIT');
    click('#modal [data-action="close"]');
    assert.equal($('.case-note'), null);
    assert.equal($('#cost').textContent, '$4.34');
    click('[data-action="measure"]');
    assert.equal($('#measured-count').value, '');
  }
  const invalid = await screen(t, 'en/retained/951162');
  assert.equal(invalid.$('#modal').open, false);
  const broken = await screen(t, 'zh/retained', false);
  assert.equal(broken.$('#modal').open, false);
});

test('middle rate has two disjoint winning ranges and a single inconclusive token count', async (t) => {
  const { click, change, $, all } = await screen(t, 'zh/edit');
  click('[data-action="sheet"]');
  change('#sheet-text', text(join(root, 'examples/middle.csv')));
  change('#sheet-kept', '3000000');
  click('#sheet-check');
  click('#sheet-apply');
  click('[data-action="measure"]');
  change('#measure-model', 'model_2', 'change');
  change('#measure-counter', 'retained', 'change');
  assert.deepEqual(
    all('.reading-band').map((b) => b.dataset.result),
    ['B_CHEAPER', 'NEED_SPLIT', 'B_CHEAPER'],
  );
  assert.equal(all('.reading-band')[1].querySelector('span').textContent, '1,000,000');
  for (const n of ['0', '999999', '1000000', '1000001', '2000000']) {
    change('#measured-count', n);
    assert.equal(
      $('#measure-preview').dataset.result,
      n === '1000000' ? 'NEED_SPLIT' : 'B_CHEAPER',
    );
  }
  change('#measured-count', '1500000');
  change('#predicate', 'max', 'change');
  assert.equal($('#measure-preview').dataset.result, 'NEED_SPLIT');
  assert.match($('.reading-price').textContent, /B \$1\.00.*5\.00/);
  change('#predicate', 'min', 'change');
  assert.equal($('#measure-preview').dataset.result, 'B_CHEAPER');
  click('#use-measurement');
  assert.match($('h1').textContent, /B/);
  click('[data-action="undo"]');
  assert.equal($('.case-note'), null);
});
