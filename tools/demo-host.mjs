// A complete conversation over pipes, with no agent account or model call.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { root, withStdio, workspace } from './local.mjs';

const zh = process.argv[2] === '--zh';
const t = (en, cn) => (zh ? cn : en);
const command = [join(root, 'tools/quote-mcp.mjs'), join(root, 'examples/aggregate.json')];

await workspace(({ opts }) =>
  withStdio(opts, command, async (ask) => {
    const { tools } = await ask('tools/list', {});
    assert.deepEqual(
      tools.map((x) => x.name),
      ['review_api_quote'],
    );
    const read = async (args = {}) => {
      const reply = await ask('tools/call', { name: tools[0].name, arguments: args });
      assert.ok(!reply.isError);
      assert.deepEqual(reply.structuredContent, JSON.parse(reply.content[0].text));
      return reply.structuredContent;
    };

    const first = await read();
    assert.equal(first.scope, 'fictional_reference');
    const { aUsd, bUsd, followUp } = first.asLoaded;
    const { row, sufficientForBAtMost, sufficientForAAtLeast } = followUp;
    assert.deepEqual([row, sufficientForBAtMost, sufficientForAAtLeast], [2, '48837', '48838']);
    console.log(t('Fictional rates · USD', '虚构费率 · 美元'));
    console.log('A', aUsd, '· B', bUsd.minimum + '–' + bUsd.maximum);
    console.log(
      t(
        'How many cached input tokens did row ' + row + ' lose on B?',
        '第 ' + row + ' 行换到 B 后损失了多少缓存输入 Token？',
      ),
    );

    for (const [n, expected] of [
      [sufficientForBAtMost, 'B_CHEAPER'],
      [sufficientForAAtLeast, 'A_CHEAPER'],
    ]) {
      const answer = await read({
        ifLost: [{ row, relation: 'exactly', lostCachedInputTokens: n }],
      });
      assert.deepEqual(answer.asLoaded, first.asLoaded);
      const scenario = answer.whatIf;
      assert.equal(scenario.decision, expected);
      assert.equal(scenario.bUsd.minimum, scenario.bUsd.maximum);
      console.log(
        t('Assume a loss of', '假设损失'),
        n,
        '· B',
        scenario.bUsd.minimum,
        '·',
        expected[0],
        t('costs less', '更便宜'),
      );
    }

    const kept = await read({
      ifRetained: [{ row: 2, relation: 'at_least', retainedCachedInputTokens: '951163' }],
    });
    assert.deepEqual(kept.asLoaded, first.asLoaded);
    assert.equal(kept.whatIf.conditions[0].relation, 'at_most');
    assert.equal(kept.whatIf.conditions[0].lostCachedInputTokens, '48837');
    assert.equal(kept.whatIf.decision, 'B_CHEAPER');
    assert.deepEqual(kept.whatIf.bUsd, { minimum: '3.48', maximum: '3.8999982' });
    console.log(
      t(
        'At least 951,163 retained means at most 48,837 lost. B costs $3.48 to $3.8999982.',
        '保留至少 951,163 个，说明少命中最多 48,837 个。B 的费用为 3.48 至 3.8999982 美元。',
      ),
    );
    const after = await read();
    assert.deepEqual(after, first);
    assert.equal(after.asLoaded.decision, 'NEED_SPLIT');
    assert.equal(after.whatIf, null);
    assert.equal(after.reference.receipts.requests.role, 'excluded_request_unit');
    console.log(
      t(
        'Checked again. The assumptions left the original answer unchanged.',
        '重读原始报价，试算没有改变原结论。',
      ),
    );
    console.log(t('Still need a measured count.', '仍需实测数据。'), after.asLoaded.decision);
  }),
);
