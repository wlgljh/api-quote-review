const el = (id) => document.getElementById(id);
const zhLabels = {
  eyebrow: '缓存保留量 · 虚构报价',
  title: '保留了九成缓存，账单会是多少？',
  intro:
    'A 有 200 万个缓存读取 Token，B 保留了其中 180 万个。少命中的 20 万个来自哪个模型，决定了哪份报价更便宜。',
  fixed: 'A · 原始费用',
  bounds: 'B · 可能的费用',
  save: '节省 $0.42',
  more: '多花 $1.30',
  boundNote: '只要再查一项数据，就能比较高低。大模型少命中了多少个缓存 Token？',
  choose: '大模型少命中的 Token 数',
  left: '0 · 全在小模型',
  right: '200,000 · 全在大模型',
  cheap: 'B 最低',
  half: '均分',
  dear: 'B 最高',
  hint: '试试 48,837 和 48,838。两次的账单按美分都显示为 $3.90，相差一个 Token 却能让结果反过来。',
  table: '当前分配的费用明细 · 美元',
  sku: '模型',
  lost: '少命中',
  total: '合计',
  how: '费用是怎样变化的？',
  rates:
    '未命中的缓存改按普通输入计价。每百万 Token，小模型增加 0.90 美元，大模型增加 9.50 美元。输入和输出总量保持不变。',
  math: '设大模型少命中 x 个 Token，则 B 的费用为 3.48 + 0.0000086 × x 美元。x 只能取整数。本例按用量线性计费，不新增命中，不计其他费用。',
  proof: '如何复核依据？',
  verify:
    '本页在设备上试算虚构案例。可用仓库中的命令验证规则来源、复跑四次 Knolo 查询和检验计算过程。查询凭据本身不能证明账单正确。',
  files: '在 GitHub 查看查询凭据',
  foot: 'Apache-2.0 · 虚构数据 · 无上传',
};
const words = [...document.querySelectorAll('[data-i]')].map((n) => [n, n.textContent]);
const buttons = [...document.querySelectorAll('[data-x]')];
let zh =
  location.hash === '#zh' ||
  (location.hash !== '#en' && navigator.language.toLowerCase().startsWith('zh'));
const group = (x) => Number(x).toLocaleString('en-US');
function renderSplit() {
  const x = el('split').value;
  const rows = example.rows.map((row) =>
    row.model === 'large' ? { ...row, lostAtLeast: x, lostAtMost: x } : row,
  );
  const r = review({ ...example, rows }, terms);
  const bWins = r.result === 'B_CHEAPER';
  el('count').textContent = group(x);
  el('marker').style.left = Number(x) / 2000 + '%';
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.x === x));
  const bill = r.low;
  const gap = '$' + bill.bMinusAUsd.replace('-', '');
  const who = bWins ? 'B' : 'A';
  el('outcome').textContent = who + (zh ? ' 少花 ' : ' costs less by ') + gap;
  el('exact').textContent = 'B  $' + bill.bUsd;
  el('outcome').parentElement.classList.toggle('higher', !bWins);
  el('billTotal').textContent = bill.bUsd;
  el('items').replaceChildren();
  for (const line of bill.allocation) {
    const tr = document.createElement('tr');
    const name = zh ? (line.model === 'small' ? '小模型' : '大模型') : line.model;
    for (const [i, value] of [name, group(line.lost), line.aUsd, line.bUsd].entries()) {
      const cell = document.createElement(i ? 'td' : 'th');
      if (!i) cell.scope = 'row';
      cell.textContent = value;
      tr.appendChild(cell);
    }
    el('items').appendChild(tr);
  }
}
function language() {
  document.documentElement.lang = zh ? 'zh-Hans' : 'en';
  document.title = zh ? 'API 报价复核 · 缓存保留量' : 'API Quote Review · Cache retention';
  el('lang').textContent = zh ? 'English' : '中文';
  el('lang').lang = zh ? 'en' : 'zh-Hans';
  for (const [n, en] of words) n.textContent = zh ? zhLabels[n.dataset.i] : en;
  renderSplit();
}
el('split').addEventListener('input', renderSplit);
el('lang').addEventListener('click', () => {
  zh = !zh;
  language();
});
for (const b of buttons)
  b.addEventListener('click', () => {
    el('split').value = b.dataset.x;
    renderSplit();
  });
language();
