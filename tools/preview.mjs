import { pico } from '../src/sweep.mjs';

// Small, static figure for both READMEs, regenerated from the verified report.
// All text below is fixed copy or an exact decimal from the public example.
export function preview(r, zh) {
  const t = (en, cn) => (zh ? cn : en);
  const left = 110,
    right = 600,
    top = 99,
    bottom = 268;
  const { firstACheaper: after, lastBCheaper: before } = r.next;
  const split = left + ((right - left) * Number(after.lost)) / Number(r.lost);
  const a =
    bottom -
    ((bottom - top) * Number(pico(r.aUsd) - pico(r.low.bUsd))) /
      Number(pico(r.high.bUsd) - pico(r.low.bUsd));
  const count = (n) => Number(n).toLocaleString('en-US');
  const title = t('One cache total, two possible winners', '同样的缓存保留量，可能得出相反的选择');
  const buyer = t('A costs less', 'A 更便宜');
  const seller = t('B costs less', 'B 更便宜');
  const cases = [
    [before, seller],
    [after, buyer],
  ];
  const node = (x, y, s, size = 18, color = '#21473e', weight = 500, anchor = 'start') =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    size +
    '" font-weight="' +
    weight +
    '" fill="' +
    color +
    '" text-anchor="' +
    anchor +
    '">' +
    s +
    '</text>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 350" width="1120" height="350" role="img" aria-labelledby="title">
<title id="title">${title}</title>
<g font-family="Segoe UI,Helvetica,Arial,PingFang SC,Microsoft YaHei,sans-serif">
<rect x="1" y="1" width="1118" height="348" rx="24" fill="#f3f8f4" stroke="#c8dcd0"/>
${node(32, 48, title, 26, '#103e36', 700)}
${node(32, 76, t('Cost in USD    /    90% of cached tokens retained', '费用（美元）    /    保留 90% 的缓存 Token'), 17, '#47675f')}
<path d="M${left} ${top}H${right}M${left} ${bottom}H${right}" stroke="#c8dcd0"/>
<path d="M${left} ${bottom}L${right} ${top}V${bottom}Z" fill="#d5eee2"/>
<path d="M${left} ${bottom}L${right} ${top}" fill="none" stroke="#00775c" stroke-width="5" stroke-linecap="round"/>
<path d="M${left} ${a}H${right}" stroke="#b95318" stroke-width="3" stroke-dasharray="9 7"/>
<path d="M${split} ${a}V${bottom}" stroke="#1e5243" stroke-width="1.7" stroke-dasharray="4 4"/>
<circle cx="${split}" cy="${a}" r="7" fill="#fff" stroke="#174c40" stroke-width="3"/>
${node(92, top + 6, '$' + r.high.bUsd, 19, '#096c50', 650, 'end')}
${node(92, a + 7, '$' + r.aUsd, 19, '#944415', 650, 'end')}
${node(92, bottom + 6, '$' + r.low.bUsd, 19, '#096c50', 650, 'end')}
${node(611, top + 6, 'B', 19, '#096c50', 700)}
${node(611, a + 7, 'A', 19, '#944415', 700)}
${node(left, 297, '0', 17, '#47675f', 500, 'middle')}
${node(right, 297, count(r.lost), 17, '#47675f', 500, 'end')}
${node(split, 297, count(after.lost), 18, '#103e36', 700, 'middle')}
${node((left + right) / 2, 328, t('Cached tokens lost on Large', '大模型少命中的缓存 Token 数'), 18, '#315d50', 550, 'middle')}
<rect x="661" y="13" rx="17" width="446" height="324" fill="#103e36"/>
${node(695, 57, t('One token changes the outcome', '只差 1 个 Token，选择就变了'), 23, '#fff', 700)}
${cases
  .map(([point, winner], i) =>
    [
      node(695, 105 + 106 * i, count(point.lost) + t(' lost', ' 个少命中'), 17, '#d5ebe2'),
      node(695, 147 + 106 * i, 'B   $' + point.bUsd, 29, '#fff', 650),
      node(1075, 145 + 106 * i, winner, 18, '#d0f69f', 700, 'end'),
    ].join('\n'),
  )
  .join('\n')}
<path d="M695 173H1075" stroke="#538176"/>
${node(695, 306, t('Both round to $3.90. Compare first.', '两者取整到美分后都是 $3.90。'), 18, '#d5ebe2')}
</g>
</svg>\n`;
}
