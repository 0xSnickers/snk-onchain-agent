# 扫链 + 雷达自动纸面交易策略与实现方案

> 状态：`v1.0`
> 适用范围：`snk-onchain-agent`（BSC / Solana，纸面模拟优先，实盘广播默认关闭）
> 关联模块：`server/src/modules/scanner/`、`server/src/modules/watch/`、`server/src/modules/paper/`

## 1. 设计目标与核心原则

将**扫链（多因子动能共振 + Stage 0 安全硬门槛）**与**雷达（自管追踪聪明钱共识买入/卖出）**融合为可自动运行的**纸面交易（Paper Trading）策略引擎**，提供完整的净值曲线、逐笔成交流水与多维盈亏归因统计。

核心工程原则：

1. **策略与执行彻底解耦**：策略引擎只产出标准化交易指令（`TradeOrderIntent`），底层通过 `TradeExecutionAdapter` 抽象执行方式。纸面阶段使用 `PaperExecutionAdapter`；未来策略验证成熟后，只需切换为 `LiveWalletExecutionAdapter`（复用现有 `market` 报价与 `execution` 确认门禁），策略、风控与账本代码无需重写。
2. **禁止理想价格自嗨**：纸面撮合必须计入真实链上摩擦成本（动态流动性滑点、DEX 手续费、链上 Gas），否则纸面收益无法指导实盘。
3. **不丢持仓盯市**：任何已开仓标的即便跌出扫链热门榜，也会通过 DexScreener 批量报价接口持续盯市，确保止盈、移动止盈与硬止损严格执行。
4. **先证伪再实盘**：按触发来源（双引擎共振 / 纯扫链 / 纯雷达）与退出原因分别统计胜率、盈亏比（Profit Factor）与最大回撤，只有连续 1–2 周样本验证正期望后再考虑实盘。

## 2. 系统分层架构

```text
扫链引擎 (ScannerService) ──┐
                            ├──▶ 策略融合与风控引擎 (PaperStrategyService)
雷达引擎 (WatchRadarService)┘              │
                                           ▼ 产出标准下单指令 (TradeOrderIntent)
                          ┌────────────────┴────────────────┐
                          ▼                                 ▼
              PaperExecutionAdapter              LiveWalletExecutionAdapter
           （当前阶段：纸面模拟撮合）            （Phase C：接入真实钱包执行）
            扣动态滑点 + DEX费 + 估算Gas
                          │
                          ▼
         账本与统计层 (PaperPortfolio / PaperPosition / PaperTrade / PaperEquitySnapshot)
```

## 3. 信号融合与入场规则

支持 3 种可配置的策略入场模式（`strategyMode`）：

| 模式 | 触发条件 | 适用场景 | 仓位权重 |
|---|---|---|---|
| `FUSION`（默认） | 扫链通过 Stage 0 硬门槛且处于推荐（`ACTIVE_PLATINUM` / `ACTIVE_SILVER`）**或**高分候选（`CANDIDATE` 且 `compositeScore >= 70`），**同时**雷达在 `radarWindowMin`（默认 30m）内捕获 `≥ minRadarWallets`（默认 2 个）追踪聪明钱买入 | 追求高胜率与低噪音 | `1.0x` 基准仓位 |
| `SCANNER_ONLY` | 扫链进入推荐（`ACTIVE_PLATINUM` / `ACTIVE_SILVER`）即开仓；若同时命中雷达共振，则按 `fusionBoostMultiplier`（默认 `1.5x`）放大至单笔上限 | 验证扫链独立期望，同时叠加雷达加权 | 扫链 `1.0x` / 共振 `1.5x` |
| `RADAR_FIRST` | 雷达率先捕获 `≥ minRadarWallets` 个聪明钱共振买入，且该标的在扫链中未触发 `BLOCKED_GATE` / `INVALIDATED`（已通过 Stage 0 硬门槛） | 抢早期赔率，靠扫链安检防蜜罐与撤池 | `0.8x` 基准仓位（若扫链同时推荐则 `1.2x`） |

### 入场前置风控门禁

任意候选标的开仓前必须全部通过：
1. 账户总开关 `enabled === true`。
2. 当前开仓数 `< maxOpenPositions`（默认 `5`）。
3. 当日已实现亏损 + 当前未实现浮亏未触发单日熔断（默认 `dailyLossLimitPct = 8%`）。
4. 标的当前无 `OPEN` 持仓，且距上次平仓已超过冷却期（默认 `reentryCooldownMin = 60` 分钟）。
5. 标的现价 `priceUsd > 0` 且流动性满足底线（`liquidityUsd >= 10_000`）。

### 单笔下单金额计算

$$\text{orderUsd} = \min\left(\text{maxPositionUsd},\; \text{signal.maxPositionUsd},\; \text{cashUsd} \times \text{maxPositionPct}\right)$$

默认参数：
- 初始虚拟本金 `initialBalanceUsd`：`$1,000`（BSC / Solana 各自独立账户）
- 单笔金额上限 `maxPositionUsd`：`$100`
- 单笔占可用现金比例上限 `maxPositionPct`：`20%`
- 最小有效开仓额：`$15`（低于此金额不开仓，避免 Gas 吞噬收益）

## 4. 自动退出与止盈止损规则

每轮评估先对所有 `OPEN` 持仓按最新真实行情更新现价与 `peakPriceUsd`，再按以下优先级判定退出：

1. **硬止损（`STOP_LOSS`）**：现价较开仓均价下跌达到 `stopLossPct`（默认 `-20%`）→ **100% 全平**。
2. **扫链硬失效联动（`SCANNER_INVALIDATED`）**：对应扫链信号转入 `INVALIDATED`（如流动性单轮骤降 `>35%`、安全红线触发、结构止损）→ **100% 全平**。
3. **雷达聪明钱跟卖（`SMART_MONEY_EXIT`）**：1h 内追踪聪明钱净卖出额超过 `$300` 且卖出笔数大于买入笔数 → **100% 全平**。
4. **分批止盈 TP1（`TAKE_PROFIT_PARTIAL`）**：未执行过分批止盈，且涨幅达到 `takeProfitPct`（默认 `+40%`）→ **卖出 50% 仓位**锁定利润，标记 `partialExitTaken = true`。
5. **移动止盈（`TRAILING_STOP`）**：已触发过 TP1（或峰值涨幅 `≥ 25%`），现价自 `peakPriceUsd` 回撤达到 `trailingStopPct`（默认 `-15%`）→ **剩余仓位 100% 全平**。
6. **超时止损（`TIME_STOP`）**：持仓超过 `maxHoldHours`（默认 `4h`）且期间峰值涨幅不足 `+10%` → **100% 全平**释放资金。

## 5. 贴近实盘的纸面撮合模型（`PaperExecutionAdapter`）

- **基础滑点**：`baseSlippageBps = 30`（`0.30%`）。
- **池子深度冲击滑点**：

$$\text{impactPct} = \min\left(5\%,\; \frac{\text{orderUsd}}{\max(\text{liquidityUsd},\; 10000)} \times 1.5\right)$$

- **实际成交价**：
  - 买入：`execPrice = midPrice × (1 + baseSlippage + impactPct)`
  - 卖出：`execPrice = midPrice × (1 - baseSlippage - impactPct)`
- **DEX 手续费**：`feeUsd = grossUsd × 0.0025`（`0.25%`）。
- **固定链上 Gas**：BSC `$0.15` / 笔，Solana `$0.05` / 笔。
- **买入净成本与数量**：账户现金扣减 `grossUsd + gasUsd`，实际买入数量按 `(grossUsd - feeUsd) / execPrice` 记账。
- **卖出净回款**：实际回款 `netUsd = max(0, grossUsd - feeUsd - gasUsd)`，计入账户现金并结算 `realizedPnlUsd`。

## 6. 数据模型（Prisma 4 张表）

- **`PaperPortfolio`**：按 `chain` 唯一，存储 `enabled`、`strategyMode`、`initialBalanceUsd`、`cashUsd`、`configJson`、`resetAt`。
- **`PaperPosition`**：记录每笔持仓的开仓来源（`FUSION` / `SCANNER` / `RADAR`）、入场价、当前价、最高价 `peakPriceUsd`、初始/剩余数量、成本、已实现/未实现盈亏、`partialExitTaken`、平仓原因 `exitReason`。
- **`PaperTrade`**：逐笔买卖流水，记录 `side`、`priceUsd`、`grossUsd`、`feeUsd`、`slippageUsd`、`gasUsd`、`netUsd`、`realizedPnlUsd`、`reason`、`entrySource`、`signalId`。
- **`PaperEquitySnapshot`**：定时净值曲线点，记录 `totalEquityUsd`、`cashUsd`、`positionsValueUsd`、`unrealizedPnlUsd`、`realizedPnlUsd`、`roiPct`、`drawdownPct`。

## 7. 收益统计与盈亏归因指标

- **账户总览**：总净值、可用现金、持仓市值、总盈亏（`Realized + Unrealized`）、总收益率（`ROI%`）、最大回撤（`Max Drawdown%`）、累计摩擦损耗（手续费 + 滑点 + Gas）。
- **交易质量**：已平仓笔数、胜率（`Win Rate%`）、盈亏比（`Profit Factor = Gross Profit / Gross Loss`）、平均盈利 / 平均亏损、单笔最佳 / 最差 PnL、平均持仓时长。
- **来源归因（`bySource`）**：分别统计 `FUSION`、`SCANNER`、`RADAR` 的闭环笔数、胜率、总净盈亏与平均收益率。
- **退出归因（`byExitReason`）**：分别统计各退出规则的触发次数与净盈亏贡献。

## 8. REST API 契约（`/api/v1/paper`）

| 方法与路径 | 用途 |
|---|---|
| `GET /paper/dashboard?chain=bsc\|solana` | 获取账户总览 KPI、策略配置、当前持仓、最近成交与净值曲线 |
| `GET /paper/analytics?chain=bsc\|solana&days=7` | 获取时间窗内的详细交易质量、来源归因、退出归因与净值序列 |
| `PATCH /paper/config` | 启停自动纸面交易、修改入场模式与风控/止盈止损参数 |
| `POST /paper/evaluate` | 手动触发一轮融合策略评估（也会在每次扫链完成后自动执行） |
| `POST /paper/positions/:id/close` | 手动按当前实时价模拟平仓 |
| `POST /paper/reset` | 重置指定链的纸面账户并清空历史持仓/流水/净值曲线 |

## 9. 分期落地路线

1. **Phase A（后端闭环）**：完成 4 张 Prisma 表与迁移、共享类型契约、`PaperExecutionAdapter`、`PaperStrategyService`（挂载到扫链完成后自动触发 + 雷达共识读取）、收益统计与归因 API 及全套单元测试。
2. **Phase B（前端看板）**：新增纸面交易看板（总开关、KPI、净值曲线、持仓/成交流水/归因复盘与参数配置）。
3. **Phase C（切真实钱包）**：纸面实盘行情跑满 1–2 周且满足正期望门禁（`Profit Factor >= 1.3`、最大回撤可控）后，实现 `LiveWalletExecutionAdapter` 接入真实钱包签名与广播。
