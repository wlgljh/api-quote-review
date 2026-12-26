import { h, t, icon, external, repo } from './ui.js';

const descriptions = () => ({
  meter: [
    t('Input convention', '输入口径'),
    t(
      'Count cached input once. A total of 1.2M that includes 1M reads leaves 200k fresh. A fresh-only counter of 200k needs no subtraction.',
      '缓存读取只计一次。120 万输入若已含 100 万缓存，普通输入就是 20 万。若表中只写 20 万普通输入，就无需再减。',
    ),
  ],
  tariff: [
    t('Offer prices', '报价单价'),
    t(
      'The sample rates come from this card. Losing one million reads costs B an extra $0.90 on small or $9.50 on large. Your rate edits apply only to your case.',
      '示例单价取自这张卡。少命中 100 万个 Token 会让 B 在小模型上多花 0.90 美元，在大模型上多花 9.50 美元。自己改过的单价只用于自定义试算。',
    ),
  ],
  allocation: [
    t('Feasible allocations', '可行的损失分配'),
    t(
      'Preserve total lost tokens, respect per-model limits and try both cost orders. Only declare a winner if the entire range strictly favors it.',
      '固定少命中的总数，遵守每个模型的上下限，按差价从低到高和从高到低各分配一次。只有整个范围都严格指向同一份报价时，才能判定哪份便宜。',
    ),
  ],
  requests: [
    t('A valid receipt with the wrong unit', '凭据有效，但单位不适用'),
    t(
      'Nine requests each retain one token. A tenth loses 991. Nine of ten requests had a cache hit, yet just 9 of 1,000 cached tokens survived.',
      '九个请求各保留一个缓存 Token，第十个请求少命中 991 个。按请求算有九成命中，按 Token 算却只保留了 1,000 个中的 9 个。',
    ),
  ],
});

export function evidencePrompt(p) {
  return h`<section class="trace">
    <div class="flex"><span class="tile-icon">${icon('shield', 24)}</span><div>
      <h2>${t('4 of 4 reference lookups replayed', '示例包的 4 条查询已全部重放')}</h2>
      <p>${
        p.original
          ? t(
              'Three support the calculation. One counts requests and was excluded.',
              '三条用于计价，另一条按请求计数，已排除。',
            )
          : t(
              'The checks cover the example. Your inputs are separate.',
              '凭据覆盖原始示例，自定义数据单独计算。',
            )
      }</p>
    </div></div>
    <button class="btn soft" data-nav="proof">${t('Inspect evidence', '查看核验依据')}${icon('arrow', 16)}</button>
  </section>`;
}

function card(name, item, i) {
  const [title, summary] = descriptions()[name];
  return h`<article class="surface evidence-card ${name === 'requests' ? 'counterexample' : ''}">
    <div class="between">
      <div class="flex"><span class="serial">0${i + 1}</span><h2>${title}</h2></div>
      <span class="badge ${name === 'requests' ? 'excluded' : 'verified'}">${icon('check', 15)}${name === 'requests' ? t('Replayed · excluded', '已重放 · 已排除') : t('Replayed · used', '已重放 · 用于示例')}</span>
    </div>
    <p>${summary}</p>
    ${
      name === 'requests' &&
      h`<div class="unit-example">
      <div><b>90%</b><span>${t('Requests with a hit', '含缓存命中的请求')}</span></div>
      <span aria-hidden="true">≠</span>
      <div><b>0.9%</b><span>${t('Cached tokens kept', '保留的缓存 Token')}</span></div>
      <button class="btn soft" data-action="unit">${icon('test', 15)}${t('Try the wrong unit', '试用错误单位计价')}</button>
    </div><p id="unit-status" aria-live="polite"></p>`
    }
    <details><summary>${t('Inspect lookup and source', '查看查询与来源原文')}</summary>
      <dl class="hashes">${[
        [t('Search', '检索词'), item.query],
        ['receiptId', item.verified.receiptId],
        ['objectId', item.objectId],
        ['resultRoot', item.resultRoot],
        ['bundleSha256', item.cite.bundleSha256],
      ].map(([label, value]) => h`<dt>${label}</dt><dd>${value}</dd>`)}</dl>
      <p class="fileline">${external(repo + '/blob/main/cards/' + name + '.md', 'cards/' + name + '.md')}
        <button class="link" data-receipt="${name}">${icon('download', 16)}${name}.receipt.json</button>
      </p>
      <pre lang="en">${item.body}</pre>
      <h3>${t('Replay and citation matching', '重放结果和引用比对')}</h3>
      <pre>${JSON.stringify({ verify: item.verified, cite: item.cite }, null, 2)}</pre>
    </details>
  </article>`;
}

export function inspect(proof) {
  return h`<section class="hero">
    <div class="between"><span class="badge verified">${icon('shield', 16)} Knolo · 4/4</span>
      <button class="link" data-action="again">${icon('undo', 16)}${t('Replay again', '重新核验')}</button></div>
    <h1>${t('What did we actually check?', '这四条凭据能说明什么？')}</h1>
    <p class="intro">${t(
      'Your device replayed four searches on the embedded pack, read the returned objects and reproduced the sample bill. A valid receipt can still answer the wrong question.',
      '本机已在内嵌示例包上重放四条查询，读取返回的原文并重算了示例费用。即使检索结果完全一致，也要核对它回答的是哪个问题。',
    )}</p>
  </section>
  <div class="proof-grid">
    <div class="stack">${Object.entries(proof.cards).map(([key, item], i) => card(key, item, i))}</div>
    <aside class="stack" aria-label="${t('Reference files', '示例文件')}">
      <section class="surface side">
        <h2>${t('Reproduce offline', '在离线环境复核')}</h2>
        <p>${t(
          'The page replays the embedded bundles with @knolo/core 6.2.4. It checks their bytes against the saved CLI citations, then compares every sample subtotal and allocation.',
          '网页使用 @knolo/core 6.2.4 重放内嵌凭据，将文件摘要与已保存的命令行引用比对，再逐项核对示例的分配和小计。',
        )}</p>
        <h3>${t('Pack identifiers', '示例包标识')}</h3>
        <dl class="pins">
          <dt>SHA-256</dt><dd>${proof.pin.sha256}</dd>
          <dt>stateRoot</dt><dd>${proof.pin.stateRoot}</dd>
        </dl>
        <button class="btn primary full" data-action="pack">${icon('download')} quotes.v5 · ${proof.bytes.length} B</button>
        <p>${t(
          'For an independent check, use Node.js 22 or 24 and the published source. The CLI also reads each object over MCP.',
          '若要独立复核，请使用 Node.js 22 或 24 和公开源码。命令行版还会通过 MCP 读取每个对象。',
        )}</p>
        <pre id="commands">git clone https://github.com/wlgljh/api-quote-review.git
cd api-quote-review
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run rebuild</pre>
        <button class="link" data-action="commands">${icon('copy', 16)}${t('Copy commands', '复制命令')}</button>
        <span id="copy-note" class="subtle"></span>
        <p>${external(repo + '/blob/main/VERIFY.md', t('Verification guide', '复核指南'))}</p>
      </section>
      <section class="boundary">
        <h2>${t('Limits of this check', '核验边界')}</h2>
        <p>${t(
          'All prices and usage in the example are invented. Replaying a lookup checks integrity against this pack. It cannot establish the truth of a provider quote or your usage. Compare the identifiers with an independent copy before relying on them.',
          '示例用量和价格均为虚构。重放查询只核对本包中的检索记录，无法验证供应商报价或个人用量的真实性。需要信任来源时，应与独立取得的包标识再次核对。',
        )}</p>
        ${external(repo + '/tree/main/evidence', t('Published evidence', '公开凭据文件'))}
      </section>
    </aside>
  </div>
  <div class="end-nav"><button class="btn primary" data-nav="compare">${icon('back')}${t('Back to comparison', '回到费用对比')}</button></div>`;
}
