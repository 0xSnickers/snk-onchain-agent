# 聪明钱雷达 · 钱包地址追踪

- 日期：2026-11-27（Asia/Shanghai）；2026-12-01 补充与产品总目标的关系
- 状态：P0 / P1（名单与动态）仍然有效；跟单改为后续阶段，见 [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md)
- 交互参考（只参考界面，不接对方数据）：[GMGN Follow（BSC）](https://gmgn.ai/follow?chain=bsc)
- 范围：本机 companion 工作台 `snk-onchain-agent`，数据保存在本机 PostgreSQL

## 1. 要解决什么问题

现在「聪明钱雷达」只是 `/market` 上的一枚胶囊，点击后进入 `/radar` 执行台（执行端会话、Four Agent ID 目标、outbox）。那是执行控制台，不是钱包地址追踪。

本轮把「聪明钱雷达」重做成本机的**钱包地址追踪**：用户自己添加、删除观察地址，名单持久化在我们的数据库里。不对接 GMGN 的关注列表、Follow / Wallet Tracker API，也不爬取或导入 GMGN 页面。

成功标准：用户可以在本机维护一份按链分开的观察钱包名单；后续阶段能看到这些地址的真实链上动态。名单在重启后还在。

## 2. 参考什么，明确不做什么

从 GMGN Follow / Wallet Tracker 的公开说明里，只借鉴交互骨架：

- 按链查看已关注钱包
- 粘贴地址，可选填写备注名，再加入名单
- 名单列表，以及这些钱包的买入 / 卖出动态
- 点进单个钱包查看更多
- 从某条动态打开代币，走我们已有的快速购买预演

下列能力明确不做，也不在界面上装成已经有：

- 登录、调用或镜像 GMGN Follow / Tracker / Copy Trade 接口
- 导入 GMGN 关注列表，或把 GMGN 的 Smart Money / KOL / Fresh / Sniper 等标签、评分搬过来
- Telegram 机器人、毫秒级推送
- 在本模块的 P0 / P1（名单与动态）里实现跟单或自动下单；跟单是 2026-12-01 确认的后续产品目标，见 [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md)，须另开阶段实现
- 虚构盈亏、胜率、余额、持仓或「聪明钱」判定
- 在本机处理私钥或广播交易（继续遵守 `WALLET_DELEGATED`）
- 把已拆除的 KOL 模块以任何形式接回来

现有市场接口里若仍使用 GMGN 作为「开盘热度」等行情源，与本模块的**名单和动态数据源**严格分离，不得用 Follow 数据填充本功能。

## 3. 信息架构

| 入口 | 路由 | 职责 |
| --- | --- | --- |
| `/market` 胶囊「聪明钱雷达」 | 改为进入 `/watch` | 钱包地址追踪（本功能） |
| 新子页 | `/watch` | 链上子页：名单 +（P1）动态。底部「链上」为父 Tab（描边图标 + 小圆点），返回落到 `/market` |
| 设置页「雷达执行台」 | 仍进入 `/radar` | 多钱包执行台，不再占用「聪明钱雷达」这个名字 |

桌面 Web 共用同一套 API，本期以 mobile 为主，Web 面板可后补。

文案约定：

- 市场胶囊与 `/watch` 主标题：聪明钱雷达
- 子页上下文：`链上 · 钱包追踪`
- `/radar` 对外名称：雷达执行台

## 4. 产品流程

### 4.1 名单（P0，必须先做完）

**空态**：说明这是本机名单、需要手动添加；主按钮为「添加钱包」。禁止放示例地址或伪装成已经在追踪的钱包。

**添加**

- 链默认取当前顶栏（本期 UI 开放 `bsc`、`solana`，与现有顶栏一致；契约可预留 `ethereum`、`base`）
- 粘贴地址，可选显示名（≤ 64 字）和备注（≤ 280 字）
- 校验失败要说清原因，成功后立即出现在列表并写入数据库

**校验**

- EVM：`0x` + 40 位十六进制；存储为 EIP-55 checksum，去重按小写比较
- Solana：合法 base58 公钥（32 字节）；链与地址类型不匹配则拒绝
- `(chain, 规范化地址)` 已存在：明确提示已在名单中，不覆盖
- 单链上限 100 个，超出提示，避免后续采集被拖垮

**列表与删除**

- 展示：显示名（没有则用短地址）、可复制的完整地址、链徽章、备注、加入时间
- 可改显示名和备注，**不能改地址**（要换地址就删除后重加，避免动态挂错）
- 删除需二次确认。文案：删除后不再追踪该地址，名单记录不可恢复。动态历史在 P1 按外键级联或保留为「已移除钱包」需在实现时选一种并写进 API 契约，推荐 P1 级联删除未展示的缓存事件，不单独做回收站

### 4.2 动态与详情（P1）

合并动态流，展示名单内钱包的链上行为。能诚实区分买入 / 卖出就区分；不能区分则标为「转账」，并注明数据来源，不猜测。

每条至少包含：时间、钱包（显示名或短地址）、方向、代币（符号、合约、若有可公开加载的 `https` 图则显示）、数量、可选 USD 估价、交易哈希（打开对应区块浏览器）、`source` 与 `fetchedAt`。

- 筛选：全部 / 买入 / 卖出
- 上游失败：明确错误，不得渲染成「没有动态」的空成功
- 空态要区分：「采集尚未开始 / RPC 未配置」与「已采集但这段时间没有交易」

钱包详情：该地址的动态列表。持仓、盈亏、胜率**只有在我们能用自己的数据算出来时才展示**，否则写明「暂无」，不要用占位数字。

### 4.3 和交易的关系

动态或详情里可以对代币走现有 QuickBuy 预演，付费口令与 `WALLET_DELEGATED` 规则不变。**追踪名单本身不触发下单、跟单或预演。** 2026-12-01 确认的自定义跟单策略是后续阶段，不改变本模块这一边界，详见 [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md)。

## 5. 数据模型

新建表，不复用 `WalletActivity`。`WalletActivity` 只记录本机委托钱包的账本，禁止把观察地址的交易写进去。

```text
WatchedWallet
  id                  uuid pk
  chain               text        -- bsc | solana | ethereum | base
  address             text        -- 展示用规范化地址（EVM checksum / Solana base58）
  addressNormalized   text        -- 去重键（EVM 小写，Solana 规范 base58）
  label               text?
  note                text?
  createdAt           timestamptz
  updatedAt           timestamptz
  unique (chain, addressNormalized)
  index (chain, createdAt)
```

P1 增加事件缓存：

```text
WatchedWalletEvent
  id, walletId, chain
  txHash, logIndex?
  blockTime
  direction           -- BUY | SELL | TRANSFER | UNKNOWN
  tokenAddress, tokenSymbol?, tokenName?, imageUrl?
  amountRaw?, amountUi?, valueUsd?
  counterparty?
  source, fetchedAt
  unique (chain, txHash, logIndex)   -- 或该链上等价的幂等键
```

`imageUrl` 必须经过现有 HTTPS 清洗（禁止带凭证、非 https）。外部请求失败不得写成成功的空结果。采集用单实例调度 + PostgreSQL 游标 / 作业，只扫用户名单里的地址，不做全链扫描；支持 backoff 与重试。

## 6. API（`/api/v1/watch`）

| 方法 | 路径 | 阶段 | 说明 |
| --- | --- | --- | --- |
| GET | `/watch/wallets?chain=` | P0 | 该链名单，按加入时间倒序 |
| POST | `/watch/wallets` | P0 | `{ chain, address, label?, note? }` |
| PATCH | `/watch/wallets/:id` | P0 | 只允许 `{ label?, note? }` |
| DELETE | `/watch/wallets/:id` | P0 | 删除该条 |
| GET | `/watch/activity?chain=&direction=&cursor=` | P1 | 合并动态，游标分页 |
| GET | `/watch/wallets/:id/activity` | P1 | 单钱包动态 |

契约放进 `packages/contracts` 与 `docs/API_CONTRACT.md`，错误风格与现有 API 一致（校验失败、重复、超过上限、未找到）。

## 7. 动态数据从哪来（P1）

优先级：

1. 本机已配置的链上 RPC（EVM / Solana 分 adapter）。按观察地址拉取转账或 swap 日志。浏览器不携带 RPC 密钥。
2. 某链 RPC 未配置时：该链**动态**展示明确的 `RPC UNSET`（或等价文案）；名单的增删改查仍然可用。
3. 代币名称、图片、价格可复用现有公开市场适配（例如 DexScreener），与名单存储分离。
4. **禁止**用 GMGN Follow / Tracker / 钱包详情接口来填充名单或动态。

## 8. 前端（mobile 本期）

- 新增 `mobile/src/app/watch.tsx` 与 `features/watch/`（名单、添加、行、P1 动态列表）
- 修改 `MarketFeedView`：聪明钱雷达胶囊改为 `router.push('/watch')`，补测试防止再跳进 `/radar`
- `/watch` 使用 `VaultShell activeTab="market"`，返回逻辑与执行台一致：有链上历史则 `back`，否则 `replace('/market')`
- 地址与备注按不可信文本展示；外部浏览器链接走已有 `openExternalUrl`
- 单测覆盖：地址校验、去重、删除确认、空态、入口路由

## 9. 阶段与验收

**P0 — 名单可用（先做）**

- 添加、改名、删除可持久化，重启后仍在
- 校验、去重、单链上限生效
- 空态诚实，无虚构钱包
- 「聪明钱雷达」进入 `/watch`；执行台仍可从设置进入 `/radar`
- 迁移、契约、API 测试、`mobile check`（以及服务端 `check`）通过
- 不提交 `.env`，不动无关的 KOL 拆除脏文件

**P1 — 动态**

- 有 RPC 时展示真实动态，来源和时间可见
- 无 RPC 或上游失败时状态明确
- 不为了「看起来像雷达」而编造成交

**P2 — 另开需求**

- 分组、本地通知、在能计算时的统计
- 自定义跟单策略及受控执行不在本文展开，见 [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md)

## 10. 分工与发布

- 后端（迁移、模块、契约、P1 采集）：本机 Codex CLI
- 前端（`/watch`、入口改道、样式）：本机 `agy` / Gemini 4 Neon High
- 不使用 Cursor cloud agent，除非用户明确要求
- 中间验收由产品负责；凑齐可用版本并发布后，再与用户一起验收，过程中不自动 `git commit` / `git push`

## 11. 建议的实现顺序

1. 契约与 Prisma 迁移 + `watch` 模块（P0 API）
2. mobile `/watch` 名单页与市场入口改道
3. 接通检查与回归（执行台 `/radar` 未被误改）
4. 另开 P1：RPC 采集与动态流
