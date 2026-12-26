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
    $(s).dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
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
  const files = [{ size: saved.length, text: async () => saved.replace('"1.50"', '"20.00"') }];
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

for (const locale of ['zh', 'en'])
  test(locale + ' landmarks, accessible names and axe DOM checks', async (t) => {
    const { click, w, doc, all } = await screen(t, locale);
    w.eval(axe.source);
    for (const page of ['compare', 'edit', 'proof', 'save']) {
      if (page === 'save') {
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
