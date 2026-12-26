# 缓存保留了九成，换报价能省钱吗？

[打开中文试算](https://wlgljh.github.io/api-quote-review/#zh) · [单文件离线版](docs/index.html) · [规则和测试说明](METHOD.md)

两种模型各有 100 万个缓存读取 Token。换到报价 B 后，合计保留 180 万个。少命中的 20 万个究竟落在哪个模型上，汇总表里没有写。

| 少命中的 20 万个 Token 来自哪里 | A 费用 | B 费用 | 差额 |
| --- | ---: | ---: | ---: |
| 全部来自小模型 | $3.90 | $3.48 | 省 $0.42 |
| 两边各占一半 | $3.90 | $4.34 | 贵 $0.44 |
| 全部来自大模型 | $3.90 | $5.20 | 贵 $1.30 |

需要再查的只有一个数。大模型少命中了多少个缓存 Token？最多 48,837 个时 B 更便宜，从 48,838 个起 A 更便宜。点击演示里的两个相邻数字，就能看见按美分显示会被抹掉的差额。

小模型每百万次少命中增加 0.90 美元，大模型增加 9.50 美元。因此每把一个少命中的 Token 从小模型挪到大模型，B 就多花 0.0000086 美元。所有用量和价格均为虚构，只考虑三项线性费用，不含计费取整、缓存写入、折扣或其他收费。

## 在本机复验

使用 Node.js 22 或 24。在仓库目录运行下列命令。安装依赖后，验证不需要网络、模型、密钥或常驻服务。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run rebuild
```

`npm run verify` 检查四份 Knolo 查询凭据，按凭据中的对象编号从本地知识包读取规则，再算一次上下界。`npm run rebuild` 只用 [四张公开规则卡](cards) 重建知识包，核对固定标识，再重新查询。凭据能复核读过哪些规则。账单能否由这些规则推出，还要另外验算。

[三份输入](examples)分别给出汇总、上限和下限。下面两条命令会得到不同结果。

```sh
node tools/replay.mjs price examples/ceiling.json
node tools/replay.mjs price examples/floor.json
```

由 wlgljh 账号持有人参赛，授权 Codex 制作、测试并提交。[Apache-2.0](LICENSE) 开源。
